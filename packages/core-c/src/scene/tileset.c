/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

#include "tileset.h"
#include "../resource/resource_manager.h"
#include "../rendering/gles_compat.h"
#include "../vendor/cJSON.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/**
 * Init for tileset.
 * @param tileset Tileset.
 */
void tileset_init(Tileset* tileset) {
    memset(tileset, 0, sizeof(Tileset));
    tileset->tile_size = 32;
    tileset->loaded = false;
}

/**
 * Load simple for tileset.
 * @param tileset Tileset.
 * @param texture_path Texture path.
 * @param tile_size Tile size.
 * @param rm Rm.
 * @return bool result.
 */
bool tileset_load_simple(Tileset* tileset, const char* texture_path, int tile_size, struct ResourceManager* rm) {
    if (!tileset || !texture_path || !rm || tile_size <= 0) return false;
    tileset_init(tileset);
    tileset->tile_size = tile_size;
    
    // Load the texture
    Texture* tex = resource_manager_load_texture(rm, texture_path);
    if (!tex) {
        fprintf(stderr, "Failed to load tileset texture: %s\n", texture_path);
        return false;
    }
    
    tileset->texture = *tex;
    tileset->sheet_width = tex->width / tile_size;
    tileset->sheet_height = tex->height / tile_size;
    
    // Generate default tile definitions
    int total_tiles = tileset->sheet_width * tileset->sheet_height;
    if (total_tiles > MAX_TILESET_TILES) {
        total_tiles = MAX_TILESET_TILES;
    }
    
    for (int i = 0; i < total_tiles; i++) {
        TileDefinition* tile = &tileset->tiles[i];
        snprintf(tile->name, MAX_TILESET_NAME, "tile_%d", i);
        tile->shape = SHAPE_FLAT_ALL;
        tile->type = TILE_FLOOR;
        tile->frame_index = i;
        tile->blocking = false;
        tile->height = 0.0f;
        tile->animated = false;
        tile->anim_frames = 1;
        tile->anim_speed = 1.0f;
    }
    
    tileset->tile_count = total_tiles;
    tileset->loaded = true;
    
    // Generate mesh data
    tileset_generate_mesh_data(tileset);
    
    printf("Tileset loaded: %s (%dx%d tiles)\n", texture_path, tileset->sheet_width, tileset->sheet_height);
    return true;
}

/**
 * Get tile uvs for tileset.
 * @param tileset Tileset.
 * @param tile_index Tile index.
 * @param out_coords Out coords.
 */
void tileset_get_tile_uvs(Tileset* tileset, int tile_index, float* out_coords) {
    if (!tileset || !tileset->loaded || !out_coords ||
        tileset->sheet_width <= 0 || tileset->sheet_height <= 0) return;
    
    int col = tile_index % tileset->sheet_width;
    int row = tile_index / tileset->sheet_width;
    
    float tile_u = 1.0f / (float)tileset->sheet_width;
    float tile_v = 1.0f / (float)tileset->sheet_height;
    
    float u0 = col * tile_u;
    float v0 = 1.0f - (row + 1) * tile_v;  // Flip V for OpenGL
    float u1 = (col + 1) * tile_u;
    float v1 = 1.0f - row * tile_v;
    
    // BL, BR, TR, TL order
    out_coords[0] = u0; out_coords[1] = v0;  // BL
    out_coords[2] = u1; out_coords[3] = v0;  // BR
    out_coords[4] = u1; out_coords[5] = v1;  // TR
    out_coords[6] = u0; out_coords[7] = v1;  // TL
}

/**
 * Get tile for tileset.
 * @param tileset Tileset.
 * @param index Index.
 * @return TileDefinition* result.
 */
TileDefinition* tileset_get_tile(Tileset* tileset, int index) {
    if (!tileset || index < 0 || index >= tileset->tile_count) {
        return NULL;
    }
    return &tileset->tiles[index];
}

/**
 * Get tile by name for tileset.
 * @param tileset Tileset.
 * @param name Name.
 * @return TileDefinition* result.
 */
TileDefinition* tileset_get_tile_by_name(Tileset* tileset, const char* name) {
    if (!tileset || !name) return NULL;
    
    for (int i = 0; i < tileset->tile_count; i++) {
        if (strcmp(tileset->tiles[i].name, name) == 0) {
            return &tileset->tiles[i];
        }
    }
    return NULL;
}

/**
 * Tileset generate mesh data.
 * @param tileset Tileset.
 */
void tileset_generate_mesh_data(Tileset* tileset) {
    if (!tileset) return;
    
    // Generate a simple quad for flat tiles
    // 6 vertices (2 triangles), each with position (3), normal (3), and texcoord (2)
    tileset->flat_vertex_count = 6;
    
    // Positions for a 1x1 quad on the XZ plane
    static float flat_positions[] = {
        // Triangle 1
        0.0f, 0.0f, 0.0f,
        1.0f, 0.0f, 0.0f,
        1.0f, 0.0f, 1.0f,
        // Triangle 2
        0.0f, 0.0f, 0.0f,
        1.0f, 0.0f, 1.0f,
        0.0f, 0.0f, 1.0f
    };
    
    // Normals (pointing up)
    static float flat_normals[] = {
        0.0f, 1.0f, 0.0f,
        0.0f, 1.0f, 0.0f,
        0.0f, 1.0f, 0.0f,
        0.0f, 1.0f, 0.0f,
        0.0f, 1.0f, 0.0f,
        0.0f, 1.0f, 0.0f
    };
    
    // Base texture coordinates (will be modified per-tile)
    static float flat_texcoords[] = {
        // Triangle 1
        0.0f, 0.0f,
        1.0f, 0.0f,
        1.0f, 1.0f,
        // Triangle 2
        0.0f, 0.0f,
        1.0f, 1.0f,
        0.0f, 1.0f
    };
    
    // Create VAO and VBOs
    glGenVertexArrays(1, &tileset->vao);
    glGenBuffers(1, &tileset->vbo_position);
    glGenBuffers(1, &tileset->vbo_normal);
    glGenBuffers(1, &tileset->vbo_texcoord);
    
    glBindVertexArray(tileset->vao);
    
    // Position buffer
    glBindBuffer(GL_ARRAY_BUFFER, tileset->vbo_position);
    glBufferData(GL_ARRAY_BUFFER, sizeof(flat_positions), flat_positions, GL_STATIC_DRAW);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 0, NULL);
    glEnableVertexAttribArray(0);
    
    // Normal buffer
    glBindBuffer(GL_ARRAY_BUFFER, tileset->vbo_normal);
    glBufferData(GL_ARRAY_BUFFER, sizeof(flat_normals), flat_normals, GL_STATIC_DRAW);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, 0, NULL);
    glEnableVertexAttribArray(1);
    
    // Texcoord buffer
    glBindBuffer(GL_ARRAY_BUFFER, tileset->vbo_texcoord);
    glBufferData(GL_ARRAY_BUFFER, sizeof(flat_texcoords), flat_texcoords, GL_DYNAMIC_DRAW);
    glVertexAttribPointer(2, 2, GL_FLOAT, GL_FALSE, 0, NULL);
    glEnableVertexAttribArray(2);
    
    glBindVertexArray(0);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    
    // Store pointer to static data
    tileset->flat_vertices = flat_positions;
    tileset->flat_normals = flat_normals;
    tileset->flat_texcoords = flat_texcoords;
}

/**
 * Loads a tileset definition from a `tileset.json` file using cJSON.
 * @param tileset Tileset.
 * @param json_path Json path.
 * @param rm ResourceManager.
 * @return bool result.
 */
bool tileset_load(Tileset* tileset, const char* json_path, struct ResourceManager* rm) {
    if (!tileset || !json_path || !rm) return false;

    char full_json_path[MAX_RESOURCE_PATH * 2];
    FILE* file = fopen(json_path, "rb");
    if (!file && rm->base_path[0] != '\0') {
        snprintf(full_json_path, sizeof(full_json_path), "%s%s", rm->base_path, json_path);
        file = fopen(full_json_path, "rb");
    }
    if (!file) {
        fprintf(stderr, "Failed to open tileset JSON: %s\n", json_path);
        return false;
    }

    fseek(file, 0, SEEK_END);
    long size = ftell(file);
    fseek(file, 0, SEEK_SET);
    if (size <= 0) {
        fclose(file);
        return false;
    }

    char* buf = (char*)malloc((size_t)size + 1);
    if (!buf) {
        fclose(file);
        return false;
    }
    size_t read_bytes = fread(buf, 1, (size_t)size, file);
    buf[read_bytes] = '\0';
    fclose(file);

    cJSON* root = cJSON_Parse(buf);
    free(buf);
    if (!root) {
        fprintf(stderr, "Failed to parse tileset JSON: %s\n", json_path);
        return false;
    }

    cJSON* src_item = cJSON_GetObjectItem(root, "src");
    cJSON* tile_size_item = cJSON_GetObjectItem(root, "tileSize");
    int tile_size = (tile_size_item && cJSON_IsNumber(tile_size_item) && tile_size_item->valueint > 0)
                        ? tile_size_item->valueint
                        : 32;

    if (!src_item || !cJSON_IsString(src_item) || !src_item->valuestring[0]) {
        cJSON_Delete(root);
        return false;
    }

    /* Resolve texture path relative to the JSON directory if not already prefixed */
    char tex_path[MAX_RESOURCE_PATH];
    const char* last_slash = strrchr(json_path, '/');
    if (last_slash && strchr(src_item->valuestring, '/') == NULL) {
        size_t dir_len = (size_t)(last_slash - json_path + 1);
        if (dir_len + strlen(src_item->valuestring) < sizeof(tex_path)) {
            memcpy(tex_path, json_path, dir_len);
            strcpy(tex_path + dir_len, src_item->valuestring);
        } else {
            snprintf(tex_path, sizeof(tex_path), "%s", src_item->valuestring);
        }
    } else {
        snprintf(tex_path, sizeof(tex_path), "%s", src_item->valuestring);
    }

    if (!tileset_load_simple(tileset, tex_path, tile_size, rm)) {
        cJSON_Delete(root);
        return false;
    }

    /* Map named texture entries `[col, row]` into TileDefinitions */
    cJSON* textures = cJSON_GetObjectItem(root, "textures");
    if (textures && cJSON_IsObject(textures)) {
        cJSON* entry = NULL;
        cJSON_ArrayForEach(entry, textures) {
            if (!entry->string || !cJSON_IsArray(entry) || cJSON_GetArraySize(entry) < 2) continue;
            int col = cJSON_GetArrayItem(entry, 0)->valueint;
            int row = cJSON_GetArrayItem(entry, 1)->valueint;
            int idx = row * tileset->sheet_width + col;
            if (idx >= 0 && idx < tileset->tile_count) {
                strncpy(tileset->tiles[idx].name, entry->string, MAX_TILESET_NAME - 1);
                tileset->tiles[idx].name[MAX_TILESET_NAME - 1] = '\0';
                tileset->tiles[idx].frame_index = idx;
            }
        }
    }

    /* Apply optional tileMetadata solid/blocking flags */
    cJSON* metadata = cJSON_GetObjectItem(root, "tileMetadata");
    if (metadata && cJSON_IsObject(metadata)) {
        cJSON* meta = NULL;
        cJSON_ArrayForEach(meta, metadata) {
            if (!meta->string || !cJSON_IsObject(meta)) continue;
            TileDefinition* def = tileset_get_tile_by_name(tileset, meta->string);
            if (!def) continue;
            cJSON* flags = cJSON_GetObjectItem(meta, "flags");
            if (flags && cJSON_IsObject(flags)) {
                cJSON* solid = cJSON_GetObjectItem(flags, "solid");
                if (solid && cJSON_IsBool(solid)) {
                    def->blocking = cJSON_IsTrue(solid);
                }
            }
        }
    }

    cJSON_Delete(root);
    return true;
}

/**
 * Destroy for tileset.
 * @param tileset Tileset.
 */
void tileset_destroy(Tileset* tileset) {
    if (!tileset) return;
    
    // Don't destroy texture here - it's managed by ResourceManager
    
    if (tileset->vao) {
        glDeleteVertexArrays(1, &tileset->vao);
    }
    if (tileset->vbo_position) {
        glDeleteBuffers(1, &tileset->vbo_position);
    }
    if (tileset->vbo_normal) {
        glDeleteBuffers(1, &tileset->vbo_normal);
    }
    if (tileset->vbo_texcoord) {
        glDeleteBuffers(1, &tileset->vbo_texcoord);
    }
    
    memset(tileset, 0, sizeof(Tileset));
}
