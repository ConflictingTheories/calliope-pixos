/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

#include "input_actions.h"
#include "../vendor/cJSON.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

/* Default dead zone for analog inputs */
#define DEFAULT_DEAD_ZONE 0.15f

/* Helper to add a binding */
/**
 * Adds binding.
 * @param manager Manager.
 * @param action Action.
 * @param type Type.
 * @param code Code.
 */
static void add_binding(InputActionManager* manager, GameAction action, 
                        InputBindingType type, int code) {
    ActionMapping* mapping = &manager->mappings[action];
    if (mapping->binding_count >= MAX_BINDINGS_PER_ACTION) {
        fprintf(stderr, "[Input] Max bindings reached for action %d\n", action);
        return;
    }
    
    InputBinding* binding = &mapping->bindings[mapping->binding_count++];
    binding->type = type;
    binding->code = code;
    binding->dead_zone = DEFAULT_DEAD_ZONE;
}

/**
 * Init for input action.
 * @param manager Manager.
 */
void input_action_init(InputActionManager* manager) {
    memset(manager, 0, sizeof(InputActionManager));
    
    manager->analog_dead_zone = DEFAULT_DEAD_ZONE;
    manager->invert_y_axis = false;
    
    /* Set up default keyboard bindings */
    
    /* Movement - WASD + Arrows */
    add_binding(manager, GAME_ACTION_MOVE_UP, BINDING_KEY, KEY_W);
    add_binding(manager, GAME_ACTION_MOVE_UP, BINDING_KEY, KEY_UP);
    add_binding(manager, GAME_ACTION_MOVE_DOWN, BINDING_KEY, KEY_S);
    add_binding(manager, GAME_ACTION_MOVE_DOWN, BINDING_KEY, KEY_DOWN);
    add_binding(manager, GAME_ACTION_MOVE_LEFT, BINDING_KEY, KEY_A);
    add_binding(manager, GAME_ACTION_MOVE_LEFT, BINDING_KEY, KEY_LEFT);
    add_binding(manager, GAME_ACTION_MOVE_RIGHT, BINDING_KEY, KEY_D);
    add_binding(manager, GAME_ACTION_MOVE_RIGHT, BINDING_KEY, KEY_RIGHT);
    
    /* Face buttons */
    add_binding(manager, GAME_ACTION_CONFIRM, BINDING_KEY, KEY_SPACE);
    add_binding(manager, GAME_ACTION_CONFIRM, BINDING_KEY, KEY_ENTER);
    add_binding(manager, GAME_ACTION_CANCEL, BINDING_KEY, KEY_ESCAPE);
    add_binding(manager, GAME_ACTION_MENU, BINDING_KEY, KEY_TAB);
    add_binding(manager, GAME_ACTION_MAP, BINDING_KEY, KEY_M);
    
    /* Shoulder buttons */
    add_binding(manager, GAME_ACTION_PREV, BINDING_KEY, KEY_Q);
    add_binding(manager, GAME_ACTION_NEXT, BINDING_KEY, KEY_E);
    add_binding(manager, GAME_ACTION_ZOOM_IN, BINDING_KEY, KEY_EQUAL);
    add_binding(manager, GAME_ACTION_ZOOM_OUT, BINDING_KEY, KEY_MINUS);
    
    /* Debug */
    add_binding(manager, GAME_ACTION_DEBUG_TOGGLE, BINDING_KEY, KEY_F1);
    add_binding(manager, GAME_ACTION_FULLSCREEN, BINDING_KEY, KEY_F11);
    
#ifdef PLATFORM_ARM_LINUX
    /* Add gamepad bindings for RG353V */
    
    /* D-pad movement */
    add_binding(manager, GAME_ACTION_MOVE_UP, BINDING_KEY, RG353V_DPAD_UP);
    add_binding(manager, GAME_ACTION_MOVE_DOWN, BINDING_KEY, RG353V_DPAD_DOWN);
    add_binding(manager, GAME_ACTION_MOVE_LEFT, BINDING_KEY, RG353V_DPAD_LEFT);
    add_binding(manager, GAME_ACTION_MOVE_RIGHT, BINDING_KEY, RG353V_DPAD_RIGHT);
    
    /* Left stick movement */
    add_binding(manager, GAME_ACTION_MOVE_RIGHT, BINDING_AXIS_POSITIVE, RG353V_AXIS_LEFT_X);
    add_binding(manager, GAME_ACTION_MOVE_LEFT, BINDING_AXIS_NEGATIVE, RG353V_AXIS_LEFT_X);
    add_binding(manager, GAME_ACTION_MOVE_DOWN, BINDING_AXIS_POSITIVE, RG353V_AXIS_LEFT_Y);
    add_binding(manager, GAME_ACTION_MOVE_UP, BINDING_AXIS_NEGATIVE, RG353V_AXIS_LEFT_Y);
    
    /* Face buttons */
    add_binding(manager, GAME_ACTION_CONFIRM, BINDING_BUTTON, RG353V_A);
    add_binding(manager, GAME_ACTION_CANCEL, BINDING_BUTTON, RG353V_B);
    add_binding(manager, GAME_ACTION_MENU, BINDING_BUTTON, RG353V_START);
    add_binding(manager, GAME_ACTION_MAP, BINDING_BUTTON, RG353V_SELECT);
    
    /* Shoulder buttons */
    add_binding(manager, GAME_ACTION_PREV, BINDING_BUTTON, RG353V_L1);
    add_binding(manager, GAME_ACTION_NEXT, BINDING_BUTTON, RG353V_R1);
    add_binding(manager, GAME_ACTION_ZOOM_OUT, BINDING_BUTTON, RG353V_L2);
    add_binding(manager, GAME_ACTION_ZOOM_IN, BINDING_BUTTON, RG353V_R2);
    
    /* Right stick for camera */
    /* These are handled specially in input_action_get_camera */
    
#else
    /* Add gamepad bindings for desktop (GLFW gamepad codes) */
    add_binding(manager, GAME_ACTION_MOVE_UP, BINDING_BUTTON, GAMEPAD_DPAD_UP);
    add_binding(manager, GAME_ACTION_MOVE_DOWN, BINDING_BUTTON, GAMEPAD_DPAD_DOWN);
    add_binding(manager, GAME_ACTION_MOVE_LEFT, BINDING_BUTTON, GAMEPAD_DPAD_LEFT);
    add_binding(manager, GAME_ACTION_MOVE_RIGHT, BINDING_BUTTON, GAMEPAD_DPAD_RIGHT);
    
    add_binding(manager, GAME_ACTION_CONFIRM, BINDING_BUTTON, GAMEPAD_A);
    add_binding(manager, GAME_ACTION_CANCEL, BINDING_BUTTON, GAMEPAD_B);
    add_binding(manager, GAME_ACTION_MENU, BINDING_BUTTON, GAMEPAD_START);
    add_binding(manager, GAME_ACTION_MAP, BINDING_BUTTON, GAMEPAD_SELECT);
    
    add_binding(manager, GAME_ACTION_PREV, BINDING_BUTTON, GAMEPAD_L1);
    add_binding(manager, GAME_ACTION_NEXT, BINDING_BUTTON, GAMEPAD_R1);
#endif
    
    printf("[Input] Action manager initialized with default bindings\n");
}

/**
 * Update for input action.
 * @param manager Manager.
 */
void input_action_update(InputActionManager* manager) {
    /* Save previous state for edge detection */
    memcpy(manager->prev_actions, manager->actions, sizeof(manager->actions));
    
    /* Update just_pressed and just_released flags */
    for (int i = 0; i < GAME_ACTION_COUNT; i++) {
        ActionState* curr = &manager->actions[i];
        ActionState* prev = &manager->prev_actions[i];
        
        curr->just_pressed = curr->pressed && !prev->pressed;
        curr->just_released = !curr->pressed && prev->pressed;
    }
}

/**
 * Input action process event.
 * @param manager Manager.
 * @param event Event.
 */
void input_action_process_event(InputActionManager* manager, PlatformInputEvent* event) {
    if (!manager || !event) return;
    
    /* Handle axis events for analog sticks */
    if (event->type == PLATFORM_INPUT_AXIS) {
        float normalized = event->value;
        
        /* Normalize axis value to -1..1 range if needed */
        /* Most axes are 0-255 or -32768 to 32767 */
        if (event->value > 1.0f || event->value < -1.0f) {
            if (event->value > 255) {
                /* Signed 16-bit */
                normalized = event->value / 32767.0f;
            } else {
                /* Unsigned 8-bit centered at 128 */
                normalized = (event->value - 128.0f) / 127.0f;
            }
        }
        
        /* Apply dead zone */
        if (fabsf(normalized) < manager->analog_dead_zone) {
            normalized = 0.0f;
        }
        
        /* Store raw axis values */
#ifdef PLATFORM_ARM_LINUX
        if (event->code == RG353V_AXIS_LEFT_X) manager->axis_left_x = normalized;
        else if (event->code == RG353V_AXIS_LEFT_Y) manager->axis_left_y = normalized;
        else if (event->code == RG353V_AXIS_RIGHT_X) manager->axis_right_x = normalized;
        else if (event->code == RG353V_AXIS_RIGHT_Y) manager->axis_right_y = normalized;
#else
        if (event->code == GAMEPAD_AXIS_LEFT_X) manager->axis_left_x = normalized;
        else if (event->code == GAMEPAD_AXIS_LEFT_Y) manager->axis_left_y = normalized;
        else if (event->code == GAMEPAD_AXIS_RIGHT_X) manager->axis_right_x = normalized;
        else if (event->code == GAMEPAD_AXIS_RIGHT_Y) manager->axis_right_y = normalized;
#endif
    }
    
    /* Find matching bindings for this event */
    for (int a = 0; a < GAME_ACTION_COUNT; a++) {
        ActionMapping* mapping = &manager->mappings[a];
        
        for (int b = 0; b < mapping->binding_count; b++) {
            InputBinding* binding = &mapping->bindings[b];
            bool match = false;
            float value = 0.0f;
            
            switch (binding->type) {
                case BINDING_KEY:
                    if (event->type == PLATFORM_INPUT_KEY && event->code == binding->code) {
                        match = true;
                        value = (event->state == PLATFORM_INPUT_PRESSED) ? 1.0f : 0.0f;
                    }
                    break;
                    
                case BINDING_BUTTON:
                    if (event->type == PLATFORM_INPUT_BUTTON && event->code == binding->code) {
                        match = true;
                        value = (event->state == PLATFORM_INPUT_PRESSED) ? 1.0f : 0.0f;
                    }
                    break;
                    
                case BINDING_AXIS_POSITIVE:
                    if (event->type == PLATFORM_INPUT_AXIS && event->code == binding->code) {
                        float normalized = event->value;
                        if (event->value > 1.0f) {
                            normalized = event->value / 32767.0f;
                        }
                        if (normalized > binding->dead_zone) {
                            match = true;
                            value = normalized;
                        } else if (normalized <= 0) {
                            match = true;
                            value = 0.0f;
                        }
                    }
                    break;
                    
                case BINDING_AXIS_NEGATIVE:
                    if (event->type == PLATFORM_INPUT_AXIS && event->code == binding->code) {
                        float normalized = event->value;
                        if (event->value > 1.0f || event->value < -1.0f) {
                            normalized = event->value / 32767.0f;
                        }
                        if (normalized < -binding->dead_zone) {
                            match = true;
                            value = -normalized;
                        } else if (normalized >= 0) {
                            match = true;
                            value = 0.0f;
                        }
                    }
                    break;
            }
            
            if (match) {
                manager->actions[a].pressed = (value > 0.5f);
                manager->actions[a].value = fmaxf(manager->actions[a].value, value);
            }
        }
    }
}

/**
 * Input action pressed.
 * @param manager Manager.
 * @param action Action.
 * @return bool result.
 */
bool input_action_pressed(InputActionManager* manager, GameAction action) {
    if (!manager || action >= GAME_ACTION_COUNT) return false;
    return manager->actions[action].pressed;
}

/**
 * Input action just pressed.
 * @param manager Manager.
 * @param action Action.
 * @return bool result.
 */
bool input_action_just_pressed(InputActionManager* manager, GameAction action) {
    if (!manager || action >= GAME_ACTION_COUNT) return false;
    return manager->actions[action].just_pressed;
}

/**
 * Input action just released.
 * @param manager Manager.
 * @param action Action.
 * @return bool result.
 */
bool input_action_just_released(InputActionManager* manager, GameAction action) {
    if (!manager || action >= GAME_ACTION_COUNT) return false;
    return manager->actions[action].just_released;
}

/**
 * Input action value.
 * @param manager Manager.
 * @param action Action.
 * @return float result.
 */
float input_action_value(InputActionManager* manager, GameAction action) {
    if (!manager || action >= GAME_ACTION_COUNT) return 0.0f;
    return manager->actions[action].value;
}

/**
 * Get movement for input action.
 * @param manager Manager.
 * @param x X.
 * @param y Y.
 */
void input_action_get_movement(InputActionManager* manager, float* x, float* y) {
    if (!manager || !x || !y) return;
    
    *x = 0.0f;
    *y = 0.0f;
    
    /* Digital movement from d-pad/keyboard */
    if (manager->actions[GAME_ACTION_MOVE_RIGHT].pressed) *x += 1.0f;
    if (manager->actions[GAME_ACTION_MOVE_LEFT].pressed) *x -= 1.0f;
    if (manager->actions[GAME_ACTION_MOVE_DOWN].pressed) *y += 1.0f;
    if (manager->actions[GAME_ACTION_MOVE_UP].pressed) *y -= 1.0f;
    
    /* Add analog stick movement */
    *x += manager->axis_left_x;
    *y += manager->axis_left_y;
    
    /* Clamp to unit circle */
    float mag = sqrtf(*x * *x + *y * *y);
    if (mag > 1.0f) {
        *x /= mag;
        *y /= mag;
    }
}

/**
 * Get camera for input action.
 * @param manager Manager.
 * @param x X.
 * @param y Y.
 */
void input_action_get_camera(InputActionManager* manager, float* x, float* y) {
    if (!manager || !x || !y) return;
    
    *x = manager->axis_right_x;
    *y = manager->axis_right_y;
    
    if (manager->invert_y_axis) {
        *y = -*y;
    }
}

/**
 * Bind for input action.
 * @param manager Manager.
 * @param action Action.
 * @param type Type.
 * @param code Code.
 */
void input_action_bind(InputActionManager* manager, GameAction action,
                       InputBindingType type, int code) {
    if (!manager || action >= GAME_ACTION_COUNT) return;
    add_binding(manager, action, type, code);
}

/**
 * Clear bindings for input action.
 * @param manager Manager.
 * @param action Action.
 */
void input_action_clear_bindings(InputActionManager* manager, GameAction action) {
    if (!manager || action >= GAME_ACTION_COUNT) return;
    manager->mappings[action].binding_count = 0;
}

/**
 * Load config for input action.
 * @param manager Manager.
 * @param filepath Filepath.
 */
void input_action_load_config(InputActionManager* manager, const char* filepath) {
    if (!manager || !filepath) return;
    FILE* file = fopen(filepath, "rb");
    if (!file) return;

    fseek(file, 0, SEEK_END);
    long size = ftell(file);
    fseek(file, 0, SEEK_SET);
    if (size <= 0) {
        fclose(file);
        return;
    }
    char* buf = (char*)malloc((size_t)size + 1);
    if (!buf) {
        fclose(file);
        return;
    }
    size_t read_bytes = fread(buf, 1, (size_t)size, file);
    buf[read_bytes] = '\0';
    fclose(file);

    cJSON* root = cJSON_Parse(buf);
    free(buf);
    if (!root) return;

    cJSON* dz = cJSON_GetObjectItem(root, "analog_dead_zone");
    if (dz && cJSON_IsNumber(dz)) manager->analog_dead_zone = (float)dz->valuedouble;
    cJSON* inv = cJSON_GetObjectItem(root, "invert_y_axis");
    if (inv && cJSON_IsBool(inv)) manager->invert_y_axis = cJSON_IsTrue(inv);

    cJSON* mappings = cJSON_GetObjectItem(root, "mappings");
    if (mappings && cJSON_IsArray(mappings)) {
        int count = cJSON_GetArraySize(mappings);
        for (int a = 0; a < count && a < GAME_ACTION_COUNT; a++) {
            cJSON* arr = cJSON_GetArrayItem(mappings, a);
            if (!arr || !cJSON_IsArray(arr)) continue;
            manager->mappings[a].binding_count = 0;
            int bcount = cJSON_GetArraySize(arr);
            for (int b = 0; b < bcount && b < MAX_BINDINGS_PER_ACTION; b++) {
                cJSON* item = cJSON_GetArrayItem(arr, b);
                if (!item || !cJSON_IsObject(item)) continue;
                cJSON* type_item = cJSON_GetObjectItem(item, "type");
                cJSON* code_item = cJSON_GetObjectItem(item, "code");
                if (!type_item || !code_item) continue;
                add_binding(manager, (GameAction)a,
                            (InputBindingType)type_item->valueint, code_item->valueint);
            }
        }
    }
    cJSON_Delete(root);
}

/**
 * Save config for input action.
 * @param manager Manager.
 * @param filepath Filepath.
 */
void input_action_save_config(InputActionManager* manager, const char* filepath) {
    if (!manager || !filepath) return;
    cJSON* root = cJSON_CreateObject();
    if (!root) return;

    cJSON_AddNumberToObject(root, "analog_dead_zone", manager->analog_dead_zone);
    cJSON_AddBoolToObject(root, "invert_y_axis", manager->invert_y_axis);

    cJSON* mappings = cJSON_AddArrayToObject(root, "mappings");
    for (int a = 0; a < GAME_ACTION_COUNT; a++) {
        cJSON* arr = cJSON_CreateArray();
        for (int b = 0; b < manager->mappings[a].binding_count; b++) {
            InputBinding* binding = &manager->mappings[a].bindings[b];
            cJSON* obj = cJSON_CreateObject();
            cJSON_AddNumberToObject(obj, "type", (int)binding->type);
            cJSON_AddNumberToObject(obj, "code", binding->code);
            cJSON_AddItemToArray(arr, obj);
        }
        cJSON_AddItemToArray(mappings, arr);
    }

    char* json = cJSON_Print(root);
    cJSON_Delete(root);
    if (!json) return;

    FILE* file = fopen(filepath, "wb");
    if (file) {
        fwrite(json, 1, strlen(json), file);
        fclose(file);
    }
    free(json);
}
