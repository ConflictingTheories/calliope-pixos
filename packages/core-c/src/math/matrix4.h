#ifndef MATRIX4_H
#define MATRIX4_H

#include "vector.h"

typedef struct {
    float m[16];
} mat4;

/**
 * Creates an identity matrix.
 * @return mat4 result.
 */
mat4 mat4_identity(void);

/**
 * Creates a perspective projection matrix.
 * @param fovy Fovy.
 * @param aspect Aspect.
 * @param near Near.
 * @param far Far.
 * @return mat4 result.
 */
mat4 mat4_perspective(float fovy, float aspect, float near, float far);

/**
 * Creates a look-at view matrix.
 * @param eye Eye.
 * @param center Center.
 * @param up Up.
 * @return mat4 result.
 */
mat4 mat4_look_at(vec3 eye, vec3 center, vec3 up);

/**
 * Translates a matrix by a vector.
 * @param m M.
 * @param v V.
 * @return mat4 result.
 */
mat4 mat4_translate(mat4 m, vec3 v);

/**
 * Rotates a matrix around an axis by an angle.
 * @param m M.
 * @param rad Rad.
 * @param axis Axis.
 * @return mat4 result.
 */
mat4 mat4_rotate(mat4 m, float rad, vec3 axis);

/**
 * Multiplies two matrices.
 * @param a A.
 * @param b B.
 * @return mat4 result.
 */
mat4 mat4_multiply(mat4 a, mat4 b);

/**
 * Copies a matrix.
 * @param dest Dest.
 * @param src Src.
 */
void mat4_set(mat4* dest, mat4 src);

/**
 * Creates an orthographic projection matrix.
 * @param left Left.
 * @param right Right.
 * @param bottom Bottom.
 * @param top Top.
 * @param near Near.
 * @param far Far.
 * @return mat4 result.
 */
mat4 mat4_ortho(float left, float right, float bottom, float top, float near, float far);

/**
 * Scales a matrix by a vector.
 * @param m M.
 * @param v V.
 * @return mat4 result.
 */
mat4 mat4_scale(mat4 m, vec3 v);

#endif // MATRIX4_H
