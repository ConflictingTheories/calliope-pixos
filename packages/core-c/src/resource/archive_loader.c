/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

#include "archive_loader.h"
#include "../engine.h"
#include "../hud/hud_manager.h"
#include "../scripting/lua_manager.h"
#include "../vendor/cJSON.h"

#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

// Include miniz for ZIP handling
#define MINIZ_NO_STDIO
#define MINIZ_NO_TIME
#define MINIZ_NO_ARCHIVE_WRITING_APIS
#include "../vendor/miniz.h"

// ============================================
// Helper Functions
// ============================================

/**
 * Ensure directory exists.
 * @param path Path.
 * @return int result.
 */
static int ensure_directory_exists(const char* path) {
    char tmp[ARCHIVE_MAX_PATH];
    char* p = NULL;
    size_t len;
    
    if (!path || !path[0]) return -1;
    snprintf(tmp, sizeof(tmp), "%s", path);
    len = strlen(tmp);
    if (len == 0) return -1;
    
    // Remove trailing slash
    if (tmp[len - 1] == '/') {
        tmp[len - 1] = '\0';
    }
    
    for (p = tmp + 1; *p; p++) {
        if (*p == '/') {
            *p = '\0';
#ifdef _WIN32
            mkdir(tmp);
#else
            mkdir(tmp, 0755);
#endif
            *p = '/';
        }
    }
    
#ifdef _WIN32
    return mkdir(tmp);
#else
    return mkdir(tmp, 0755);
#endif
}

/**
 * Starts with.
 * @param str Str.
 * @param prefix Prefix.
 * @return bool result.
 */
static bool starts_with(const char* str, const char* prefix) {
    size_t prefix_len = strlen(prefix);
    size_t str_len = strlen(str);
    
    if (str_len < prefix_len) return false;
    return strncmp(str, prefix, prefix_len) == 0;
}

// ============================================
// Archive Functions Implementation
// ============================================

/**
 * Open for archive.
 * @param archive Archive.
 * @param path Path.
 * @return int result.
 */
int archive_open(ArchiveHandle* archive, const char* path) {
    if (!archive || !path) return -1;
    
    memset(archive, 0, sizeof(ArchiveHandle));
    strncpy(archive->archive_path, path, ARCHIVE_MAX_PATH - 1);
    
    printf("Opening archive: %s\n", path);
    
    // Read the entire file into memory
    FILE* file = fopen(path, "rb");
    if (!file) {
        fprintf(stderr, "Failed to open archive file: %s\n", path);
        return -1;
    }
    
    fseek(file, 0, SEEK_END);
    size_t file_size = ftell(file);
    fseek(file, 0, SEEK_SET);
    
    unsigned char* file_data = (unsigned char*)malloc(file_size);
    if (!file_data) {
        fprintf(stderr, "Failed to allocate memory for archive\n");
        fclose(file);
        return -1;
    }
    
    if (fread(file_data, 1, file_size, file) != file_size) {
        fprintf(stderr, "Failed to read archive file\n");
        free(file_data);
        fclose(file);
        return -1;
    }
    fclose(file);
    
    // Initialize miniz archive
    mz_zip_archive* zip = (mz_zip_archive*)malloc(sizeof(mz_zip_archive));
    if (!zip) {
        fprintf(stderr, "Failed to allocate miniz archive\n");
        free(file_data);
        return -1;
    }
    
    memset(zip, 0, sizeof(mz_zip_archive));
    
    if (!mz_zip_reader_init_mem(zip, file_data, file_size, 0)) {
        fprintf(stderr, "Failed to initialize ZIP reader: %s\n", 
                mz_zip_get_error_string(mz_zip_get_last_error(zip)));
        free(zip);
        free(file_data);
        return -1;
    }
    
    archive->zip_archive = zip;
    archive->file_data = file_data;
    archive->loaded = true;
    
    // Build entry list
    int num_files = (int)mz_zip_reader_get_num_files(zip);
    archive->entry_count = 0;
    
    for (int i = 0; i < num_files && archive->entry_count < ARCHIVE_MAX_FILES; i++) {
        mz_zip_archive_file_stat file_stat;
        if (!mz_zip_reader_file_stat(zip, i, &file_stat)) {
            continue;
        }
        
        ArchiveEntry* entry = &archive->entries[archive->entry_count];
        strncpy(entry->path, file_stat.m_filename, ARCHIVE_MAX_PATH - 1);
        entry->size = (size_t)file_stat.m_uncomp_size;
        entry->offset = i;  // Store file index
        entry->is_directory = mz_zip_reader_is_file_a_directory(zip, i);
        
        archive->entry_count++;
    }
    
    printf("Archive opened: %d files\n", archive->entry_count);
    
    // Load manifest
    if (archive_load_manifest(archive) == 0) {
        printf("Manifest loaded: %s v%s\n", 
               archive->manifest.name, 
               archive->manifest.version);
    }
    
    return 0;
}

/**
 * Close for archive.
 * @param archive Archive.
 */
void archive_close(ArchiveHandle* archive) {
    if (!archive || !archive->loaded) return;
    
    if (archive->zip_archive) {
        mz_zip_archive* zip = (mz_zip_archive*)archive->zip_archive;
        
        // End the reader and free the caller-owned backing buffer
        mz_zip_reader_end(zip);
        free(zip);
        archive->zip_archive = NULL;
    }
    if (archive->file_data) {
        free(archive->file_data);
        archive->file_data = NULL;
    }
    
    archive->loaded = false;
    archive->entry_count = 0;
    
    printf("Archive closed\n");
}

/**
 * Archive file exists.
 * @param archive Archive.
 * @param path Path.
 * @return bool result.
 */
bool archive_file_exists(ArchiveHandle* archive, const char* path) {
    if (!archive || !archive->loaded || !path) return false;
    
    mz_zip_archive* zip = (mz_zip_archive*)archive->zip_archive;
    return mz_zip_reader_locate_file(zip, path, NULL, 0) >= 0;
}

/**
 * Read file for archive.
 * @param archive Archive.
 * @param path Path.
 * @param out_buffer Out buffer.
 * @param out_size Out size.
 * @return int result.
 */
int archive_read_file(ArchiveHandle* archive, const char* path, 
                      unsigned char** out_buffer, size_t* out_size) {
    if (!archive || !archive->loaded || !path || !out_buffer || !out_size) {
        return -1;
    }
    
    mz_zip_archive* zip = (mz_zip_archive*)archive->zip_archive;
    
    int file_index = mz_zip_reader_locate_file(zip, path, NULL, 0);
    if (file_index < 0) {
        fprintf(stderr, "File not found in archive: %s\n", path);
        return -1;
    }
    
    mz_zip_archive_file_stat file_stat;
    if (!mz_zip_reader_file_stat(zip, file_index, &file_stat)) {
        fprintf(stderr, "Failed to get file stats: %s\n", path);
        return -1;
    }
    
    size_t size = (size_t)file_stat.m_uncomp_size;
    unsigned char* buffer = (unsigned char*)malloc(size);
    if (!buffer) {
        fprintf(stderr, "Failed to allocate buffer for file: %s\n", path);
        return -1;
    }
    
    if (!mz_zip_reader_extract_to_mem(zip, file_index, buffer, size, 0)) {
        fprintf(stderr, "Failed to extract file: %s\n", path);
        free(buffer);
        return -1;
    }
    
    *out_buffer = buffer;
    *out_size = size;
    
    return 0;
}

/**
 * Read text for archive.
 * @param archive Archive.
 * @param path Path.
 * @param out_string Out string.
 * @return int result.
 */
int archive_read_text(ArchiveHandle* archive, const char* path, char** out_string) {
    unsigned char* buffer = NULL;
    size_t size = 0;
    
    if (archive_read_file(archive, path, &buffer, &size) != 0) {
        return -1;
    }
    
    // Allocate string with null terminator
    char* str = (char*)malloc(size + 1);
    if (!str) {
        free(buffer);
        return -1;
    }
    
    memcpy(str, buffer, size);
    str[size] = '\0';
    
    free(buffer);
    *out_string = str;
    
    return 0;
}

/**
 * Read JSON for archive.
 * @param archive Archive.
 * @param path Path.
 * @return cJSON* result.
 */
cJSON* archive_read_json(ArchiveHandle* archive, const char* path) {
    char* json_str = NULL;
    
    if (archive_read_text(archive, path, &json_str) != 0) {
        return NULL;
    }
    
    cJSON* json = cJSON_Parse(json_str);
    free(json_str);
    
    if (!json) {
        fprintf(stderr, "Failed to parse JSON: %s\n", path);
        fprintf(stderr, "Parse error: %s\n", cJSON_GetErrorPtr());
        return NULL;
    }
    
    return json;
}

/**
 * Load manifest for archive.
 * @param archive Archive.
 * @return int result.
 */
int archive_load_manifest(ArchiveHandle* archive) {
    if (!archive || !archive->loaded) return -1;
    
    // Try different manifest names
    const char* manifest_names[] = {
        "manifest.json",
        "manifest.local.json",
        "package.json",
        NULL
    };
    
    cJSON* manifest_json = NULL;
    for (int i = 0; manifest_names[i] && !manifest_json; i++) {
        manifest_json = archive_read_json(archive, manifest_names[i]);
    }
    
    if (!manifest_json) {
        fprintf(stderr, "No manifest found in archive\n");
        return -1;
    }
    
    GameManifest* m = &archive->manifest;
    
    // Parse basic info (support both Spritz 1.2 "title" and legacy "name")
    cJSON* title = cJSON_GetObjectItem(manifest_json, "title");
    cJSON* name = cJSON_GetObjectItem(manifest_json, "name");
    if (title && cJSON_IsString(title)) {
        strncpy(m->name, title->valuestring, sizeof(m->name) - 1);
    } else if (name && cJSON_IsString(name)) {
        strncpy(m->name, name->valuestring, sizeof(m->name) - 1);
    } else {
        strcpy(m->name, "Untitled Game");
    }
    
    cJSON* version = cJSON_GetObjectItem(manifest_json, "version");
    if (version && cJSON_IsString(version)) {
        strncpy(m->version, version->valuestring, sizeof(m->version) - 1);
    } else {
        strcpy(m->version, "1.0.0");
    }
    
    cJSON* author = cJSON_GetObjectItem(manifest_json, "author");
    if (author && cJSON_IsString(author)) {
        strncpy(m->author, author->valuestring, sizeof(m->author) - 1);
    }
    
    cJSON* desc = cJSON_GetObjectItem(manifest_json, "description");
    if (desc && cJSON_IsString(desc)) {
        strncpy(m->description, desc->valuestring, sizeof(m->description) - 1);
    }
    
    // Parse entry point (support Spritz 1.2 "initialZones" array and legacy "entry.zone")
    cJSON* initial_zones = cJSON_GetObjectItem(manifest_json, "initialZones");
    if (initial_zones && cJSON_IsArray(initial_zones) && cJSON_GetArraySize(initial_zones) > 0) {
        cJSON* first_zone = cJSON_GetArrayItem(initial_zones, 0);
        if (first_zone && cJSON_IsString(first_zone)) {
            strncpy(m->entry_zone, first_zone->valuestring, sizeof(m->entry_zone) - 1);
        }
    }
    cJSON* entry = cJSON_GetObjectItem(manifest_json, "entry");
    if (entry) {
        cJSON* zone = cJSON_GetObjectItem(entry, "zone");
        if (m->entry_zone[0] == '\0' && zone && cJSON_IsString(zone)) {
            strncpy(m->entry_zone, zone->valuestring, sizeof(m->entry_zone) - 1);
        }
        
        cJSON* pos = cJSON_GetObjectItem(entry, "position");
        if (pos && cJSON_IsString(pos)) {
            strncpy(m->entry_position, pos->valuestring, sizeof(m->entry_position) - 1);
        }
    }
    
    // Parse asset paths
    cJSON* paths = cJSON_GetObjectItem(manifest_json, "paths");
    if (paths) {
        cJSON* sprites = cJSON_GetObjectItem(paths, "sprites");
        if (sprites && cJSON_IsString(sprites)) {
            strncpy(m->sprites_path, sprites->valuestring, sizeof(m->sprites_path) - 1);
        } else {
            strcpy(m->sprites_path, "sprites/");
        }
        
        cJSON* tilesets = cJSON_GetObjectItem(paths, "tilesets");
        if (tilesets && cJSON_IsString(tilesets)) {
            strncpy(m->tilesets_path, tilesets->valuestring, sizeof(m->tilesets_path) - 1);
        } else {
            strcpy(m->tilesets_path, "tilesets/");
        }
        
        cJSON* maps = cJSON_GetObjectItem(paths, "maps");
        if (maps && cJSON_IsString(maps)) {
            strncpy(m->maps_path, maps->valuestring, sizeof(m->maps_path) - 1);
        } else {
            strcpy(m->maps_path, "maps/");
        }
        
        cJSON* audio = cJSON_GetObjectItem(paths, "audio");
        if (audio && cJSON_IsString(audio)) {
            strncpy(m->audio_path, audio->valuestring, sizeof(m->audio_path) - 1);
        } else {
            strcpy(m->audio_path, "audio/");
        }
        
        cJSON* scripts = cJSON_GetObjectItem(paths, "scripts");
        if (scripts && cJSON_IsString(scripts)) {
            strncpy(m->scripts_path, scripts->valuestring, sizeof(m->scripts_path) - 1);
        } else {
            strcpy(m->scripts_path, "scripts/");
        }
        
        cJSON* textures = cJSON_GetObjectItem(paths, "textures");
        if (textures && cJSON_IsString(textures)) {
            strncpy(m->textures_path, textures->valuestring, sizeof(m->textures_path) - 1);
        } else {
            strcpy(m->textures_path, "textures/");
        }
    } else {
        // Default paths
        strcpy(m->sprites_path, "sprites/");
        strcpy(m->tilesets_path, "tilesets/");
        strcpy(m->maps_path, "maps/");
        strcpy(m->audio_path, "audio/");
        strcpy(m->scripts_path, "scripts/");
        strcpy(m->textures_path, "textures/");
    }
    
    // Parse display settings
    cJSON* display = cJSON_GetObjectItem(manifest_json, "display");
    if (display) {
        cJSON* width = cJSON_GetObjectItem(display, "width");
        if (width && cJSON_IsNumber(width)) {
            m->screen_width = width->valueint;
        } else {
            m->screen_width = 800;
        }
        
        cJSON* height = cJSON_GetObjectItem(display, "height");
        if (height && cJSON_IsNumber(height)) {
            m->screen_height = height->valueint;
        } else {
            m->screen_height = 600;
        }
        
        cJSON* fullscreen = cJSON_GetObjectItem(display, "fullscreen");
        m->fullscreen = fullscreen && cJSON_IsTrue(fullscreen);
    } else {
        m->screen_width = 800;
        m->screen_height = 600;
        m->fullscreen = false;
    }
    
    cJSON_Delete(manifest_json);
    archive->manifest_loaded = true;
    
    return 0;
}

/**
 * Get manifest for archive.
 * @param archive Archive.
 * @return GameManifest* result.
 */
const GameManifest* archive_get_manifest(ArchiveHandle* archive) {
    if (!archive || !archive->manifest_loaded) return NULL;
    return &archive->manifest;
}

/**
 * Archive list directory.
 * @param archive Archive.
 * @param dir_path Dir path.
 * @param out_paths Out paths.
 * @param max_paths Max paths.
 * @return int result.
 */
int archive_list_directory(ArchiveHandle* archive, const char* dir_path,
                           char out_paths[][ARCHIVE_MAX_PATH], int max_paths) {
    if (!archive || !archive->loaded || !dir_path || !out_paths) return 0;
    
    int count = 0;
    size_t dir_len = strlen(dir_path);
    
    for (int i = 0; i < archive->entry_count && count < max_paths; i++) {
        ArchiveEntry* entry = &archive->entries[i];
        
        if (starts_with(entry->path, dir_path) && !entry->is_directory) {
            // Check that it's a direct child (no additional slashes)
            const char* rest = entry->path + dir_len;
            const char* slash = strchr(rest, '/');
            
            if (!slash || slash[1] == '\0') {
                strncpy(out_paths[count], entry->path, ARCHIVE_MAX_PATH - 1);
                count++;
            }
        }
    }
    
    return count;
}

/**
 * Archive extract file.
 * @param archive Archive.
 * @param path Path.
 * @param dest_path Dest path.
 * @return int result.
 */
int archive_extract_file(ArchiveHandle* archive, const char* path, const char* dest_path) {
    if (!archive || !archive->loaded || !path || !dest_path) return -1;
    
    unsigned char* buffer = NULL;
    size_t size = 0;
    
    if (archive_read_file(archive, path, &buffer, &size) != 0) {
        return -1;
    }
    
    // Ensure directory exists
    char dir_path[ARCHIVE_MAX_PATH];
    strncpy(dir_path, dest_path, ARCHIVE_MAX_PATH - 1);
    char* last_slash = strrchr(dir_path, '/');
    if (last_slash) {
        *last_slash = '\0';
        ensure_directory_exists(dir_path);
    }
    
    // Write file
    FILE* file = fopen(dest_path, "wb");
    if (!file) {
        fprintf(stderr, "Failed to create file: %s\n", dest_path);
        free(buffer);
        return -1;
    }
    
    fwrite(buffer, 1, size, file);
    fclose(file);
    free(buffer);
    
    return 0;
}

/**
 * Checks whether safe archive entry path.
 * @param rel_path Rel path.
 * @return bool result.
 */
static bool is_safe_archive_entry_path(const char* rel_path) {
    if (!rel_path || !rel_path[0]) return false;
    if (rel_path[0] == '/' || rel_path[0] == '\\') return false;
    if (strchr(rel_path, '\\') != NULL || strchr(rel_path, ':') != NULL) return false;
    const char* p = rel_path;
    while (*p) {
        if (p[0] == '.' && p[1] == '.' && (p[2] == '/' || p[2] == '\0')) {
            return false;
        }
        const char* slash = strchr(p, '/');
        if (!slash) break;
        p = slash + 1;
    }
    return true;
}

/**
 * Archive extract all.
 * @param archive Archive.
 * @param dest_dir Dest dir.
 * @return int result.
 */
int archive_extract_all(ArchiveHandle* archive, const char* dest_dir) {
    if (!archive || !archive->loaded || !dest_dir) return -1;
    
    ensure_directory_exists(dest_dir);
    strncpy(archive->extract_dir, dest_dir, ARCHIVE_MAX_PATH - 1);
    
    for (int i = 0; i < archive->entry_count; i++) {
        ArchiveEntry* entry = &archive->entries[i];
        
        if (entry->is_directory) continue;
        if (!is_safe_archive_entry_path(entry->path)) {
            fprintf(stderr, "Blocked unsafe archive entry path: %s\n", entry->path);
            continue;
        }
        
        char dest_path[ARCHIVE_MAX_PATH * 2];
        snprintf(dest_path, sizeof(dest_path), "%s/%s", dest_dir, entry->path);
        
        if (archive_extract_file(archive, entry->path, dest_path) != 0) {
            fprintf(stderr, "Failed to extract: %s\n", entry->path);
        }
    }
    
    archive->use_extraction = true;
    printf("Extracted %d files to: %s\n", archive->entry_count, dest_dir);
    
    return 0;
}

// ============================================
// Game Package Loading (High-Level)
// ============================================

// Global archive handle (one game at a time)
static ArchiveHandle g_current_archive = {0};

/**
 * Load for game package.
 * @param engine Engine.
 * @param archive_path Archive path.
 * @return int result.
 */
int game_package_load(struct GLEngine* engine, const char* archive_path) {
    if (!engine || !archive_path) return -1;
    
    // Close any existing package
    if (g_current_archive.loaded) {
        game_package_unload(engine);
    }
    
    // Open the archive
    if (archive_open(&g_current_archive, archive_path) != 0) {
        return -1;
    }
    
    // Get manifest
    const GameManifest* manifest = archive_get_manifest(&g_current_archive);
    if (!manifest) {
        fprintf(stderr, "Package has no valid manifest\n");
        archive_close(&g_current_archive);
        return -1;
    }
    
    printf("Loading game: %s v%s\n", manifest->name, manifest->version);
    printf("  Author: %s\n", manifest->author);
    printf("  Entry zone: %s at %s\n", manifest->entry_zone, manifest->entry_position);
    
    // Extract package into a per-package cache directory and point ResourceManager there
    char safe_name[64];
    size_t si = 0;
    for (size_t i = 0; manifest->name[i] != '\0' && si + 1 < sizeof(safe_name); i++) {
        char ch = manifest->name[i];
        bool ok = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') ||
                  (ch >= '0' && ch <= '9') || ch == '_' || ch == '-';
        safe_name[si++] = ok ? ch : '_';
    }
    safe_name[si] = '\0';
    if (safe_name[0] == '\0') strcpy(safe_name, "package");

    char extract_root[ARCHIVE_MAX_PATH];
    snprintf(extract_root, sizeof(extract_root), "/tmp/pixos_pkg_%s", safe_name);
    if (archive_extract_all(&g_current_archive, extract_root) == 0 && engine->resource_manager) {
        resource_manager_clear_textures(engine->resource_manager);
        snprintf(engine->resource_manager->base_path,
                 sizeof(engine->resource_manager->base_path),
                 "%s/", extract_root);
    }

    // Mount embedded PixoPack 1.1 libraries (`packs/<id>/pack.json`), pack params,
    // `scripts/lib/*.pxs`, and `data/*.json` into `pixos.db`
    if (engine->lua) {
        cJSON* manifest_raw = archive_read_json(&g_current_archive, "manifest.json");
        cJSON* manifest_packs = manifest_raw ? cJSON_GetObjectItem(manifest_raw, "packs") : NULL;

        for (int i = 0; i < g_current_archive.entry_count; i++) {
            const char* ep = g_current_archive.entries[i].path;
            if (g_current_archive.entries[i].is_directory) continue;

            // 1. Embedded folder pack: packs/<id>/pack.json
            if (starts_with(ep, "packs/") && strlen(ep) > 16) {
                const char* suffix = ep + strlen(ep) - 10;
                if (strcmp(suffix, "/pack.json") == 0) {
                    cJSON* pack_json = archive_read_json(&g_current_archive, ep);
                    if (pack_json) {
                        cJSON* pack_id_item = cJSON_GetObjectItem(pack_json, "id");
                        const char* pack_id = (pack_id_item && cJSON_IsString(pack_id_item))
                            ? pack_id_item->valuestring
                            : NULL;
                        cJSON* plugin = cJSON_GetObjectItem(pack_json, "plugin");
                        cJSON* ns_item = plugin ? cJSON_GetObjectItem(plugin, "namespace") : NULL;
                        cJSON* entry_item = plugin ? cJSON_GetObjectItem(plugin, "entry") : NULL;

                        // Merge plugin.params.*.default with manifest.json packs[].params overrides
                        cJSON* resolved_params = cJSON_CreateObject();
                        cJSON* param_defs = plugin ? cJSON_GetObjectItem(plugin, "params") : NULL;
                        if (param_defs && cJSON_IsObject(param_defs)) {
                            const cJSON* def = NULL;
                            cJSON_ArrayForEach(def, param_defs) {
                                if (def->string && cJSON_IsObject(def)) {
                                    const cJSON* def_val = cJSON_GetObjectItem(def, "default");
                                    if (def_val) {
                                        cJSON_AddItemToObject(resolved_params, def->string, cJSON_Duplicate(def_val, 1));
                                    }
                                }
                            }
                        }
                        if (manifest_packs && cJSON_IsArray(manifest_packs) && pack_id) {
                            const cJSON* mp = NULL;
                            cJSON_ArrayForEach(mp, manifest_packs) {
                                const cJSON* mp_id = cJSON_IsObject(mp) ? cJSON_GetObjectItem(mp, "id") : NULL;
                                if (mp_id && cJSON_IsString(mp_id) && strcmp(mp_id->valuestring, pack_id) == 0) {
                                    const cJSON* overrides = cJSON_GetObjectItem(mp, "params");
                                    if (overrides && cJSON_IsObject(overrides)) {
                                        const cJSON* ov = NULL;
                                        cJSON_ArrayForEach(ov, overrides) {
                                            if (ov->string) {
                                                cJSON_DeleteItemFromObject(resolved_params, ov->string);
                                                cJSON_AddItemToObject(resolved_params, ov->string, cJSON_Duplicate(ov, 1));
                                            }
                                        }
                                    }
                                    break;
                                }
                            }
                        }
                        if (pack_id) {
                            lua_manager_set_pack_params(engine->lua, pack_id, resolved_params);
                        }
                        if (ns_item && cJSON_IsString(ns_item)) {
                            lua_manager_set_pack_params(engine->lua, ns_item->valuestring, resolved_params);
                        }
                        cJSON_Delete(resolved_params);

                        if (ns_item && cJSON_IsString(ns_item) && entry_item && cJSON_IsString(entry_item)) {
                            size_t dir_len = (size_t)(suffix - ep) + 1;  // includes trailing '/'
                            char script_path[ARCHIVE_MAX_PATH];
                            if (dir_len + strlen(entry_item->valuestring) < sizeof(script_path)) {
                                memcpy(script_path, ep, dir_len);
                                strcpy(script_path + dir_len, entry_item->valuestring);
                                char* script_src = NULL;
                                if (archive_read_text(&g_current_archive, script_path, &script_src) == 0 && script_src) {
                                    lua_manager_mount_pack_script(engine->lua, ns_item->valuestring, script_src);
                                    free(script_src);
                                }
                            }
                        }
                        cJSON_Delete(pack_json);
                    }
                }
            } else if (starts_with(ep, "scripts/lib/")) {
                // 2. Project-local reusable library: scripts/lib/<name>.pxs
                size_t elen = strlen(ep);
                if (elen > 16 && strcmp(ep + elen - 4, ".pxs") == 0) {
                    const char* fname = ep + 12;
                    char ns[64];
                    size_t nlen = (elen - 16 < sizeof(ns) - 1) ? (elen - 16) : (sizeof(ns) - 1);
                    memcpy(ns, fname, nlen);
                    ns[nlen] = '\0';
                    char* script_src = NULL;
                    if (archive_read_text(&g_current_archive, ep, &script_src) == 0 && script_src) {
                        lua_manager_mount_pack_script(engine->lua, ns, script_src);
                        free(script_src);
                    }
                }
            } else if (starts_with(ep, "data/")) {
                // 3. ContentDatabase JSON tables: data/<collection>.json -> pixos.db
                size_t elen = strlen(ep);
                const char* fname = ep + 5;
                if (elen > 10 && strcmp(ep + elen - 5, ".json") == 0 && strchr(fname, '/') == NULL) {
                    char tbl[64];
                    size_t tlen = (elen - 10 < sizeof(tbl) - 1) ? (elen - 10) : (sizeof(tbl) - 1);
                    memcpy(tbl, fname, tlen);
                    tbl[tlen] = '\0';
                    cJSON* db_json = archive_read_json(&g_current_archive, ep);
                    if (db_json) {
                        lua_manager_load_db_table(engine->lua, tbl, db_json);
                        cJSON_Delete(db_json);
                    }
                }
            }
        }

        if (manifest_raw) {
            cJSON_Delete(manifest_raw);
        }
    }

    // Load entry zone into engine->world
    if (engine->world) {
        const char* entry_zone = manifest->entry_zone[0] ? manifest->entry_zone : "main";
        world_load_zone(engine->world, entry_zone);
    }
    
    // Hide main menu if HUD is available
    if (engine->hud && engine->hud->active_menu) {
        engine->hud->active_menu->visible = false;
        engine->hud->active_menu = NULL;
    }
    
    return 0;
}

/**
 * Game package unload.
 * @param engine Engine.
 */
void game_package_unload(struct GLEngine* engine) {
    if (!engine) return;
    
    if (g_current_archive.loaded) {
        archive_close(&g_current_archive);
    }
    
    // Show main menu again
    if (engine->hud) {
        engine->hud->active_menu = &engine->hud->main_menu;
        engine->hud->main_menu.visible = true;
    }
}

/**
 * Get archive for game package.
 * @param engine Engine.
 * @return ArchiveHandle* result.
 */
ArchiveHandle* game_package_get_archive(struct GLEngine* engine) {
    (void)engine;  // Currently unused, but kept for API consistency
    
    if (!g_current_archive.loaded) return NULL;
    return &g_current_archive;
}
