#ifndef VECTOR_H
#define VECTOR_H

#include <math.h>

typedef struct {
    float x;
    float y;
} vec2;

typedef struct {
    float x;
    float y;
    float z;
} vec3;

typedef struct {
    float x;
    float y;
    float z;
    float w;
} vec4;

/**
 * vec2 operations.
 * @param x X.
 * @param y Y.
 * @return vec2 result.
 */
vec2 vec2_new(float x, float y);
/**
 * Add for VEC2.
 * @param a A.
 * @param b B.
 * @return vec2 result.
 */
vec2 vec2_add(vec2 a, vec2 b);
/**
 * VEC2 sub.
 * @param a A.
 * @param b B.
 * @return vec2 result.
 */
vec2 vec2_sub(vec2 a, vec2 b);
/**
 * Scale for VEC2.
 * @param v V.
 * @param s S.
 * @return vec2 result.
 */
vec2 vec2_scale(vec2 v, float s);
/**
 * Dot for VEC2.
 * @param a A.
 * @param b B.
 * @return float result.
 */
float vec2_dot(vec2 a, vec2 b);
/**
 * Length for VEC2.
 * @param v V.
 * @return float result.
 */
float vec2_length(vec2 v);
/**
 * Normalize for VEC2.
 * @param v V.
 * @return vec2 result.
 */
vec2 vec2_normalize(vec2 v);

/**
 * Creates a new vec3.
 * @param x X.
 * @param y Y.
 * @param z Z.
 * @return vec3 result.
 */
vec3 vec3_new(float x, float y, float z);

/**
 * Adds two vectors.
 * @param a A.
 * @param b B.
 * @return vec3 result.
 */
vec3 vec3_add(vec3 a, vec3 b);

/**
 * Subtracts two vectors.
 * @param a A.
 * @param b B.
 * @return vec3 result.
 */
vec3 vec3_sub(vec3 a, vec3 b);

/**
 * Scales a vector by a scalar.
 * @param v V.
 * @param s S.
 * @return vec3 result.
 */
vec3 vec3_scale(vec3 v, float s);

/**
 * Calculates the cross product of two vectors.
 * @param a A.
 * @param b B.
 * @return vec3 result.
 */
vec3 vec3_cross(vec3 a, vec3 b);

/**
 * Calculates the dot product of two vectors.
 * @param a A.
 * @param b B.
 * @return float result.
 */
float vec3_dot(vec3 a, vec3 b);

/**
 * Calculates the length of a vector.
 * @param v V.
 * @return float result.
 */
float vec3_length(vec3 v);

/**
 * Normalizes a vector.
 * @param v V.
 * @return vec3 result.
 */
vec3 vec3_normalize(vec3 v);

#endif // VECTOR_H
