#ifndef SHADER_H
#define SHADER_H

#include "gles_compat.h"
#include "../generated/shader_types.h"

typedef struct {
    GLuint program_id;
} Shader;

/**
 * Creates and compiles a shader from source code.
 * @param shader_code Shader code.
 * @param shader_type Shader type.
 * @return GLuint result.
 */
GLuint compile_shader(const char* shader_code, GLenum shader_type);

/**
 * Links compiled shaders into a program.
 * @param vertex_shader Vertex shader.
 * @param fragment_shader Fragment shader.
 * @return GLuint result.
 */
GLuint link_program(GLuint vertex_shader, GLuint fragment_shader);

/**
 * Creates a shader program from vertex and fragment shader source codes.
 * @param vertex_shader_src Vertex shader src.
 * @param fragment_shader_src Fragment shader src.
 * @return Shader result.
 */
Shader shader_create(const char* vertex_shader_src, const char* fragment_shader_src);

/**
 * Uses the shader program.
 * @param shader Shader.
 */
void shader_use(Shader* shader);

/**
 * Deletes the shader program.
 * @param shader Shader.
 */
void shader_destroy(Shader* shader);

/**
 * Uniform setters.
 * @param shader Shader.
 * @param name Name.
 * @param value Value.
 */
void shader_set_mat4(Shader* shader, const char* name, float* value);
/**
 * Set VEC2 for shader.
 * @param shader Shader.
 * @param name Name.
 * @param x X.
 * @param y Y.
 */
void shader_set_vec2(Shader* shader, const char* name, float x, float y);
/**
 * Set VEC3 for shader.
 * @param shader Shader.
 * @param name Name.
 * @param x X.
 * @param y Y.
 * @param z Z.
 */
void shader_set_vec3(Shader* shader, const char* name, float x, float y, float z);
/**
 * Set VEC4 for shader.
 * @param shader Shader.
 * @param name Name.
 * @param x X.
 * @param y Y.
 * @param z Z.
 * @param w W.
 */
void shader_set_vec4(Shader* shader, const char* name, float x, float y, float z, float w);
/**
 * Set float for shader.
 * @param shader Shader.
 * @param name Name.
 * @param value Value.
 */
void shader_set_float(Shader* shader, const char* name, float value);
/**
 * Set int for shader.
 * @param shader Shader.
 * @param name Name.
 * @param value Value.
 */
void shader_set_int(Shader* shader, const char* name, int value);

#endif // SHADER_H
