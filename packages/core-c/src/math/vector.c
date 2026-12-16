#include "vector.h"

/* vec2 operations */

/**
 * New for VEC2.
 * @param x X.
 * @param y Y.
 * @return vec2 result.
 */
vec2 vec2_new(float x, float y) {
    vec2 v = {x, y};
    return v;
}

/**
 * Add for VEC2.
 * @param a A.
 * @param b B.
 * @return vec2 result.
 */
vec2 vec2_add(vec2 a, vec2 b) {
    vec2 result = {a.x + b.x, a.y + b.y};
    return result;
}

/**
 * VEC2 sub.
 * @param a A.
 * @param b B.
 * @return vec2 result.
 */
vec2 vec2_sub(vec2 a, vec2 b) {
    vec2 result = {a.x - b.x, a.y - b.y};
    return result;
}

/**
 * Scale for VEC2.
 * @param v V.
 * @param s S.
 * @return vec2 result.
 */
vec2 vec2_scale(vec2 v, float s) {
    vec2 result = {v.x * s, v.y * s};
    return result;
}

/**
 * Dot for VEC2.
 * @param a A.
 * @param b B.
 * @return float result.
 */
float vec2_dot(vec2 a, vec2 b) {
    return a.x * b.x + a.y * b.y;
}

/**
 * Length for VEC2.
 * @param v V.
 * @return float result.
 */
float vec2_length(vec2 v) {
    return sqrtf(v.x * v.x + v.y * v.y);
}

/**
 * Normalize for VEC2.
 * @param v V.
 * @return vec2 result.
 */
vec2 vec2_normalize(vec2 v) {
    float len = vec2_length(v);
    if (len > 0) {
        return vec2_scale(v, 1.0f / len);
    }
    return v;
}

/* vec3 operations */

/**
 * New for VEC3.
 * @param x X.
 * @param y Y.
 * @param z Z.
 * @return vec3 result.
 */
vec3 vec3_new(float x, float y, float z) {
    vec3 v = {x, y, z};
    return v;
}

/**
 * Add for VEC3.
 * @param a A.
 * @param b B.
 * @return vec3 result.
 */
vec3 vec3_add(vec3 a, vec3 b) {
    vec3 result = {a.x + b.x, a.y + b.y, a.z + b.z};
    return result;
}

/**
 * VEC3 sub.
 * @param a A.
 * @param b B.
 * @return vec3 result.
 */
vec3 vec3_sub(vec3 a, vec3 b) {
    vec3 result = {a.x - b.x, a.y - b.y, a.z - b.z};
    return result;
}

/**
 * Scale for VEC3.
 * @param v V.
 * @param s S.
 * @return vec3 result.
 */
vec3 vec3_scale(vec3 v, float s) {
    vec3 result = {v.x * s, v.y * s, v.z * s};
    return result;
}

/**
 * Cross for VEC3.
 * @param a A.
 * @param b B.
 * @return vec3 result.
 */
vec3 vec3_cross(vec3 a, vec3 b) {
    vec3 result = {
        a.y * b.z - a.z * b.y,
        a.z * b.x - a.x * b.z,
        a.x * b.y - a.y * b.x
    };
    return result;
}

/**
 * Dot for VEC3.
 * @param a A.
 * @param b B.
 * @return float result.
 */
float vec3_dot(vec3 a, vec3 b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Length for VEC3.
 * @param v V.
 * @return float result.
 */
float vec3_length(vec3 v) {
    return sqrtf(v.x * v.x + v.y * v.y + v.z * v.z);
}

/**
 * Normalize for VEC3.
 * @param v V.
 * @return vec3 result.
 */
vec3 vec3_normalize(vec3 v) {
    float len = vec3_length(v);
    if (len > 0) {
        return vec3_scale(v, 1.0f / len);
    }
    return v;
}
