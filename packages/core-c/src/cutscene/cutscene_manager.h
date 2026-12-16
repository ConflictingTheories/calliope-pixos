/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

#ifndef CUTSCENE_MANAGER_H
#define CUTSCENE_MANAGER_H

#include <stdbool.h>

// Forward declarations
struct GLEngine;
struct HudManager;

typedef struct CutsceneManager CutsceneManager;

// Maximum values
#define CUTSCENE_MAX_STEPS 64
#define CUTSCENE_MAX_SCENES 32
#define CUTSCENE_MAX_NAME_LENGTH 64
#define CUTSCENE_MAX_CUTOUTS 4
#define CUTSCENE_MAX_CHARACTERS 16
#define CUTSCENE_MAX_PATH_LENGTH 128

// ============================================
// Cutscene Step Types
// ============================================

typedef enum {
    CUTSCENE_STEP_NONE = 0,
    CUTSCENE_STEP_WAIT,             // Wait for specified milliseconds
    CUTSCENE_STEP_TRANSITION,       // Screen transition (fade in/out)
    CUTSCENE_STEP_LOAD_ZONE,        // Load a new zone
    CUTSCENE_STEP_ACTION,           // Run a custom action (Lua callback)
    CUTSCENE_STEP_SET_BACKDROP,     // Set backdrop image
    CUTSCENE_STEP_SHOW_CUTOUT,      // Show character cutout
    CUTSCENE_STEP_CLEAR_CUTOUTS,    // Clear all cutouts
    CUTSCENE_STEP_DIALOGUE,         // Show dialogue text
    CUTSCENE_STEP_WAIT_INPUT,       // Wait for player input
    CUTSCENE_STEP_PLAY_SOUND,       // Play a sound effect
    CUTSCENE_STEP_PLAY_MUSIC,       // Play background music
    CUTSCENE_STEP_SET_FLAG,         // Set a game flag
    CUTSCENE_STEP_SPRITE_ACTION,    // Trigger sprite action
} CutsceneStepType;

// ============================================
// Transition Effects
// ============================================

typedef enum {
    TRANSITION_NONE = 0,
    TRANSITION_FADE,
    TRANSITION_WIPE_LEFT,
    TRANSITION_WIPE_RIGHT,
    TRANSITION_WIPE_UP,
    TRANSITION_WIPE_DOWN,
    TRANSITION_DISSOLVE,
    TRANSITION_PIXELATE,
} TransitionEffect;

typedef enum {
    TRANSITION_DIR_IN = 0,
    TRANSITION_DIR_OUT,
} TransitionDirection;

// ============================================
// Cutscene Step Structure
// ============================================

typedef struct {
    CutsceneStepType type;
    
    // Common parameters
    int duration_ms;
    
    // Type-specific parameters (union for memory efficiency)
    union {
        // WAIT
        struct {
            int wait_ms;
        } wait;
        
        // TRANSITION
        struct {
            TransitionEffect effect;
            TransitionDirection direction;
        } transition;
        
        // LOAD_ZONE
        struct {
            char zone_name[64];
            bool use_transition;
        } load_zone;
        
        // ACTION (Lua callback)
        struct {
            char callback_name[64];
        } action;
        
        // SET_BACKDROP
        struct {
            char texture_path[128];
        } backdrop;
        
        // SHOW_CUTOUT
        struct {
            char texture_path[128];
            int position;  // 0 = left, 1 = right
        } cutout;
        
        // DIALOGUE
        struct {
            char text[512];
            char speaker[64];
            char portrait_path[128];
        } dialogue;
        
        // PLAY_SOUND / PLAY_MUSIC
        struct {
            char sound_path[128];
            float volume;
            bool loop;
        } audio;
        
        // SET_FLAG
        struct {
            char flag_name[64];
            int value;
        } flag;
        
        // SPRITE_ACTION
        struct {
            char sprite_id[64];
            char action_name[64];
        } sprite_action;
    } params;
    
} CutsceneStep;

// ============================================
// Cutscene Definition
// ============================================

typedef struct {
    char name[CUTSCENE_MAX_NAME_LENGTH];
    CutsceneStep steps[CUTSCENE_MAX_STEPS];
    int step_count;
    bool registered;
} CutsceneDefinition;

// ============================================
// Cutout State
// ============================================

typedef struct {
    unsigned int texture;
    int position;  // 0 = left, 1 = right
    bool active;
} CutoutState;

// ============================================
// Character Definition
// ============================================

typedef struct {
    char name[CUTSCENE_MAX_NAME_LENGTH];
    char sprite_path[CUTSCENE_MAX_PATH_LENGTH];
    char portrait_path[CUTSCENE_MAX_PATH_LENGTH];
    unsigned int portrait_texture;
    bool registered;
} CharacterDefinition;

// ============================================
// Cutscene Manager
// ============================================

struct CutsceneManager {
    struct GLEngine* engine;
    
    // Registered cutscenes
    CutsceneDefinition scenes[CUTSCENE_MAX_SCENES];
    int scene_count;
    
    // Current playback state
    bool active;
    int current_scene_index;
    int current_step_index;
    double step_start_time;
    double step_duration;
    bool waiting_for_step;
    
    // Transition state
    bool transitioning;
    TransitionEffect transition_effect;
    TransitionDirection transition_direction;
    float transition_progress;  // 0.0 to 1.0
    double transition_start_time;
    double transition_duration;
    
    // Backdrop state
    unsigned int backdrop_texture;
    bool has_backdrop;
    
    // Cutout states
    CutoutState cutouts[CUTSCENE_MAX_CUTOUTS];
    int cutout_count;
    
    // Dialogue state (points to HUD's textbox)
    bool dialogue_active;
    
    // Character registry
    CharacterDefinition characters[CUTSCENE_MAX_CHARACTERS];
    int character_count;
    
    bool initialized;
};

// ============================================
// Cutscene Manager Functions
// ============================================

/**
 * Initialize the cutscene manager
 * @param cm Cm.
 * @param engine Engine.
 * @return int result.
 */
int cutscene_manager_init(CutsceneManager* cm, struct GLEngine* engine);

/**
 * Destroy the cutscene manager
 * @param cm Cm.
 */
void cutscene_manager_destroy(CutsceneManager* cm);

/**
 * Register a cutscene definition
 * @param cm Cutscene manager
 * @param name Cutscene name
 * @param steps Array of steps
 * @param step_count Number of steps
 * @return 0 on success, -1 on failure
 */
int cutscene_register(CutsceneManager* cm, const char* name, 
                      CutsceneStep* steps, int step_count);

/**
 * Check if a cutscene is registered
 * @param cm Cm.
 * @param name Name.
 * @return bool result.
 */
bool cutscene_is_registered(CutsceneManager* cm, const char* name);

/**
 * Start playing a cutscene by name
 * @param cm Cutscene manager
 * @param name Cutscene name
 * @return 0 on success, -1 if not found
 */
int cutscene_start(CutsceneManager* cm, const char* name);

/**
 * Skip the currently playing cutscene
 * @param cm Cm.
 */
void cutscene_skip(CutsceneManager* cm);

/**
 * Check if a cutscene is currently running
 * @param cm Cm.
 * @return bool result.
 */
bool cutscene_is_running(CutsceneManager* cm);

/**
 * Update the cutscene manager (call each frame)
 * @param cm Cutscene manager
 * @param delta_time Time since last frame in seconds
 */
void cutscene_manager_update(CutsceneManager* cm, double delta_time);

/**
 * Render cutscene elements (backdrop, cutouts, transitions)
 * Called by HUD manager
 * @param cm Cm.
 */
void cutscene_render(CutsceneManager* cm);

// ============================================
// Step Builder Functions
// ============================================

/**
 * Create a wait step
 * @param ms Ms.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_wait(int ms);

/**
 * Create a transition step
 * @param effect Effect.
 * @param direction Direction.
 * @param duration_ms Duration ms.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_transition(TransitionEffect effect, 
                                       TransitionDirection direction, 
                                       int duration_ms);

/**
 * Create a load zone step
 * @param zone_name Zone name.
 * @param use_transition Use transition.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_load_zone(const char* zone_name, bool use_transition);

/**
 * Create a dialogue step
 * @param text Text.
 * @param speaker Speaker.
 * @param portrait_path Portrait path.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_dialogue(const char* text, const char* speaker,
                                     const char* portrait_path);

/**
 * Create a set backdrop step
 * @param texture_path Texture path.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_set_backdrop(const char* texture_path);

/**
 * Create a show cutout step
 * @param texture_path Texture path.
 * @param position Position.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_show_cutout(const char* texture_path, int position);

/**
 * Create a clear cutouts step
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_clear_cutouts(void);

/**
 * Create a play sound step
 * @param sound_path Sound path.
 * @param volume Volume.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_play_sound(const char* sound_path, float volume);

/**
 * Create a play music step
 * @param music_path Music path.
 * @param volume Volume.
 * @param loop Loop.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_play_music(const char* music_path, float volume, bool loop);

/**
 * Create a set flag step
 * @param flag_name Flag name.
 * @param value Value.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_set_flag(const char* flag_name, int value);

/**
 * Create a Lua action step
 * @param callback_name Callback name.
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_action(const char* callback_name);

/**
 * Create a wait for input step
 * @return CutsceneStep result.
 */
CutsceneStep cutscene_step_wait_input(void);

// ============================================
// JSON Loading
// ============================================

/**
 * Load a cutscene from JSON
 * @param cm Cutscene manager
 * @param json_path Path to JSON file
 * @return 0 on success, -1 on failure
 */
int cutscene_load_from_json(CutsceneManager* cm, const char* json_path);

/**
 * Load a cutscene from JSON string
 * @param cm Cutscene manager
 * @param name Cutscene name
 * @param json_string JSON content
 * @return 0 on success, -1 on failure
 */
int cutscene_load_from_json_string(CutsceneManager* cm, const char* name, 
                                    const char* json_string);

/**
 * Load a cutscene from PXC (.pxc) DSL script
 * @param cm Cutscene manager
 * @param pxc_path Path to PXC file
 * @return 0 on success, -1 on failure
 */
int cutscene_load_from_pxc(CutsceneManager* cm, const char* pxc_path);

/**
 * Load a cutscene from PXC (.pxc) DSL string
 * @param cm Cutscene manager
 * @param name Cutscene name
 * @param pxc_string PXC script content
 * @return 0 on success, -1 on failure
 */
int cutscene_load_from_pxc_string(CutsceneManager* cm, const char* name, 
                                   const char* pxc_string);

/**
 * Register a character definition
 * @param cm Cm.
 * @param name Name.
 * @param sprite Sprite.
 * @param portrait Portrait.
 * @return int result.
 */
int cutscene_register_character(CutsceneManager* cm, const char* name,
                                const char* sprite, const char* portrait);

/**
 * Get a character definition by name
 * @param cm Cm.
 * @param name Name.
 * @return CharacterDefinition* result.
 */
CharacterDefinition* cutscene_get_character(CutsceneManager* cm, const char* name);

#endif // CUTSCENE_MANAGER_H
