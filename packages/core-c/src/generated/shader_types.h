/*
 * ---------------------------------------------------------------
 *        Calliope - Pixos Engine - GENERATED FILE
 * ---------------------------------------------------------------
 * THIS FILE IS AUTO-GENERATED FROM specs/*.json
 * DO NOT EDIT MANUALLY - Changes will be overwritten!
 * 
 * Shader type constants
 * ---------------------------------------------------------------
 */

#ifndef PIXOS_GENERATED_SHADER_TYPES_H
#define PIXOS_GENERATED_SHADER_TYPES_H

/* Shader types */
typedef enum {
    SHADER_SPRITE = 0,
    SHADER_SPRITE_LIT = 1,
    SHADER_TILE = 2,
    SHADER_MODEL = 3,
    SHADER_BILLBOARD = 4,
    SHADER_BLUR = 5,
    SHADER_BLOOM = 6,
    SHADER_PIXELATE = 7,
    SHADER_CRT = 8,
    SHADER_VIGNETTE = 9,
    SHADER_COLOR_GRADE = 10,
    SHADER_POSTERIZE = 11,
    SHADER_OUTLINE = 12,
    SHADER_CHROMATIC = 13,
    SHADER_SHAKE = 14,
    SHADER_FADE = 15,
    SHADER_DISSOLVE = 16,
    SHADER_WIPE = 17,
    SHADER_SLIDE = 18,
    SHADER_IRIS = 19,
    SHADER_PIXELATE_TRANSITION = 20,
    SHADER_CROSS_BLUR = 21,
    SHADER_SWIRL = 22,
    SHADER_SKY_GRADIENT = 23,
    SHADER_SKY_STARS = 24,
    SHADER_SKY_COSMIC = 25,
    SHADER_SKY_MATRIX = 26,
    SHADER_SKY_MORNING = 27,
    SHADER_SKY_NEON = 28,
    SHADER_SKY_SUNSET = 29,
    SHADER_PARTICLE_POINT = 30,
    SHADER_PARTICLE_QUAD = 31,
    SHADER_PARTICLE_ADDITIVE = 32,
    SHADER_PARTICLE_TRAIL = 33,
    SHADER_PICKER = 34,
    SHADER_DEPTH = 35,
    SHADER_NORMAL = 36,
    SHADER_WIREFRAME = 37
} ShaderType;

/* Uniform types */
typedef enum {
    UNIFORM_FLOAT = 0,
    UNIFORM_VEC2 = 1,
    UNIFORM_VEC3 = 2,
    UNIFORM_VEC4 = 3,
    UNIFORM_MAT3 = 4,
    UNIFORM_MAT4 = 5,
    UNIFORM_SAMPLER2D = 6,
    UNIFORM_SAMPLERCUBE = 7,
    UNIFORM_INT = 8,
    UNIFORM_BOOL = 9
} UniformType;


#endif /* PIXOS_GENERATED_SHADER_TYPES_H */
