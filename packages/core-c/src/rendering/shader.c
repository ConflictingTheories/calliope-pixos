#include "shader.h"
#include <stdio.h>
#include <stdlib.h> // For malloc, free
#include <string.h> // For strlen

/**
 * Utility function to check shader compilation/linking errors.
 * @param shader Shader.
 * @param type Type.
 * @param message Message.
 */
static void check_shader_error(GLuint shader, GLenum type, const char* message) {
    GLint success;
    GLchar info_log[1024];
    if (type == GL_COMPILE_STATUS) {
        glGetShaderiv(shader, GL_COMPILE_STATUS, &success);
        if (!success) {
            glGetShaderInfoLog(shader, 1024, NULL, info_log);
            fprintf(stderr, "ERROR::SHADER_COMPILATION_ERROR of type: %s\n%s\n", message, info_log);
        }
    } else if (type == GL_LINK_STATUS) {
        glGetProgramiv(shader, GL_LINK_STATUS, &success);
        if (!success) {
            glGetProgramInfoLog(shader, 1024, NULL, info_log);
            fprintf(stderr, "ERROR::PROGRAM_LINKING_ERROR of type: %s\n%s\n", message, info_log);
        }
    } else {
        fprintf(stderr, "ERROR::UNKNOWN_SHADER_ERROR_TYPE\n");
    }
}

/**
 * Compiles shader.
 * @param shader_code Shader code.
 * @param shader_type Shader type.
 * @return GLuint result.
 */
GLuint compile_shader(const char* shader_code, GLenum shader_type) {
    GLuint shader = glCreateShader(shader_type);
    glShaderSource(shader, 1, &shader_code, NULL);
    glCompileShader(shader);
    check_shader_error(shader, GL_COMPILE_STATUS, (shader_type == GL_VERTEX_SHADER ? "VERTEX" : "FRAGMENT"));
    return shader;
}

/**
 * Links program.
 * @param vertex_shader Vertex shader.
 * @param fragment_shader Fragment shader.
 * @return GLuint result.
 */
GLuint link_program(GLuint vertex_shader, GLuint fragment_shader) {
    GLuint program = glCreateProgram();
    glAttachShader(program, vertex_shader);
    glAttachShader(program, fragment_shader);
    glLinkProgram(program);
    check_shader_error(program, GL_LINK_STATUS, "PROGRAM");
    // Delete the shaders as they're linked into our program now and no longer necessary
    glDeleteShader(vertex_shader);
    glDeleteShader(fragment_shader);
    return program;
}

/**
 * Create for shader.
 * @param vertex_shader_src Vertex shader src.
 * @param fragment_shader_src Fragment shader src.
 * @return Shader result.
 */
Shader shader_create(const char* vertex_shader_src, const char* fragment_shader_src) {
    Shader shader;
    GLuint vertex_shader = compile_shader(vertex_shader_src, GL_VERTEX_SHADER);
    GLuint fragment_shader = compile_shader(fragment_shader_src, GL_FRAGMENT_SHADER);
    shader.program_id = link_program(vertex_shader, fragment_shader);
    printf("Shader program created with ID: %u\n", shader.program_id);
    return shader;
}

/**
 * Use for shader.
 * @param shader Shader.
 */
void shader_use(Shader* shader) {
    glUseProgram(shader->program_id);
}

/**
 * Destroy for shader.
 * @param shader Shader.
 */
void shader_destroy(Shader* shader) {
    glDeleteProgram(shader->program_id);
    shader->program_id = 0; // Mark as invalid
}

/**
 * Uniform setters.
 * @param shader Shader.
 * @param name Name.
 * @param value Value.
 */
void shader_set_mat4(Shader* shader, const char* name, float* value) {
    GLint location = glGetUniformLocation(shader->program_id, name);
    printf("Setting uniform '%s' at location: %d\n", name, location);
    glUniformMatrix4fv(location, 1, GL_FALSE, value);
}

/**
 * Set VEC2 for shader.
 * @param shader Shader.
 * @param name Name.
 * @param x X.
 * @param y Y.
 */
void shader_set_vec2(Shader* shader, const char* name, float x, float y) {
    glUniform2f(glGetUniformLocation(shader->program_id, name), x, y);
}

/**
 * Set VEC3 for shader.
 * @param shader Shader.
 * @param name Name.
 * @param x X.
 * @param y Y.
 * @param z Z.
 */
void shader_set_vec3(Shader* shader, const char* name, float x, float y, float z) {
    glUniform3f(glGetUniformLocation(shader->program_id, name), x, y, z);
}

/**
 * Set VEC4 for shader.
 * @param shader Shader.
 * @param name Name.
 * @param x X.
 * @param y Y.
 * @param z Z.
 * @param w W.
 */
void shader_set_vec4(Shader* shader, const char* name, float x, float y, float z, float w) {
    glUniform4f(glGetUniformLocation(shader->program_id, name), x, y, z, w);
}

/**
 * Set float for shader.
 * @param shader Shader.
 * @param name Name.
 * @param value Value.
 */
void shader_set_float(Shader* shader, const char* name, float value) {
    glUniform1f(glGetUniformLocation(shader->program_id, name), value);
}

/**
 * Set int for shader.
 * @param shader Shader.
 * @param name Name.
 * @param value Value.
 */
void shader_set_int(Shader* shader, const char* name, int value) {
    glUniform1i(glGetUniformLocation(shader->program_id, name), value);
}
