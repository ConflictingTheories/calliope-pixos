import { flow } from 'mushu-flow/core';
import { PXSLTranspiler } from 'pixospritz-core/engine/shaders/pxsl/index.js';

const IDENTITY_4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const IDENTITY_3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const VERTEX_STRIDE = 12 * Float32Array.BYTES_PER_ELEMENT;

function toWebGL2(source, stage) {
  let glsl = source
    .replace(/^\s*precision\s+\w+\s+float\s*;?/gm, '')
    .replace(/\battribute\b/g, 'in')
    .replace(/\bvarying\b/g, stage === 'vertex' ? 'out' : 'in')
    .replace(/\btexture2D\s*\(/g, 'texture(');

  if (stage === 'fragment') {
    glsl = glsl.replace(/\bgl_FragColor\b/g, 'pxFragmentColor');
    glsl = `out vec4 pxFragmentColor;\n${glsl}`;
  }

  return `#version 300 es\nprecision highp float;\n${glsl}`;
}

function makePxslPreviewFriendly(source) {
  // The PXSL parser treats `let` inside main as raw GLSL text, so declarations
  // survive as invalid GLSL and newline statement boundaries are lost. Hoist
  // typed declarations into the PXSL block, then leave ordinary assignments
  // in main. This keeps the package's concise `let name = value` syntax.
  const typeOf = (expression, valueTypes) => {
    const expr = expression.trim();
    if (
      /\b(?:length|distance|dot|fresnel|pxsl_fresnel|noise|pxsl_noise|step|pulse|pxsl_pulse|sin|cos|tan|pow|exp|sqrt|abs|smoothstep)\s*\(/.test(
        expr
      )
    )
      return 'float';
    if (/\.(?:r|g|b|a)\b/.test(expr)) return 'float';
    if (/\.rgb\b/.test(expr)) return 'vec3';
    if (/\.rgba\b/.test(expr)) return 'vec4';
    if (/\b(?:sample|pxsl_sample)\s*\(/.test(expr)) return 'vec4';
    if (/\b(?:waveUV|pxsl_waveUV)\s*\(/.test(expr)) return 'vec2';
    if (/\bvec([234])\s*\(/.test(expr)) return `vec${expr.match(/\bvec([234])\s*\(/)[1]}`;
    if (/\.rgba?\b/.test(expr)) return expr.match(/\.rgba?\b/)[0] === '.rgb' ? 'vec3' : 'vec4';
    if (/\b(?:brighten|pxsl_brighten)\s*\(/.test(expr)) {
      const arg = expr.match(/\w+\s*\(\s*([\w.]+)/)?.[1];
      return valueTypes.get(arg) || 'vec3';
    }
    const normalize = expr.match(/\bnormalize\s*\(\s*([^)]*)\)/);
    if (normalize) {
      const inner = normalize[1].trim();
      if (/\bvec([234])\s*\(/.test(inner)) return `vec${inner.match(/\bvec([234])\s*\(/)[1]}`;
      return valueTypes.get(inner) || 'vec3';
    }
    const firstArgument = expr.match(/\bmix\s*\(\s*([^,]+)/)?.[1]?.trim();
    if (firstArgument) {
      if (/\.rgb\b|\bvec3\b/.test(firstArgument)) return 'vec3';
      if (/\.rgba?\b|\bvec4\b/.test(firstArgument)) return 'vec4';
      return valueTypes.get(firstArgument) || 'float';
    }
    const identifiers = expr.match(/[A-Za-z_]\w*/g) || [];
    return (
      identifiers.map(name => valueTypes.get(name)).find(type => type?.startsWith('vec')) || 'float'
    );
  };

  const renamed = source
    // Avoid renaming GLSL ES 300 `texture(...)` function calls; only rename bare variable identifier.
    .replace(/\btexture\b(?!\s*\()/g, 'previewTexture')
    // `normal` is tokenized as a PXSL type, although the demo uses it as an
    // input variable. Renaming that identifier keeps the package source
    // intact while allowing older shaders to preview through the transpiler.
    .replace(/\bnormal\b/g, 'previewNormal')
    .replace(/\bcolor\b/g, 'previewColor');

  const lines = renamed.split('\n');
  const output = [];
  let inMain = false;
  let declarations = [];
  let declarationIndex = -1;
  let mainBraceDepth = 0;
  let valueTypes = new Map();
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^main\s*\{/.test(trimmed)) {
      valueTypes = new Map();
      for (const [, name, type] of renamed.matchAll(
        /(?:input|uniform|output)\s+(\w+)\s*:\s*(\w+)/g
      )) {
        valueTypes.set(name, type);
      }
      declarations = [];
      declarationIndex = output.length;
      inMain = true;
      mainBraceDepth = 1;
      output.push(line);
      continue;
    }
    if (inMain) {
      mainBraceDepth += (line.match(/{/g) || []).length - (line.match(/}/g) || []).length;
      if (mainBraceDepth === 0) {
        output.splice(declarationIndex, 0, ...declarations);
        inMain = false;
        output.push(line);
        continue;
      }
    }
    const local = inMain && line.match(/^(\s*)let\s+(\w+)\s*=\s*(.*?)\s*$/);
    if (local) {
      const [, indent, name, expression] = local;
      const type = typeOf(expression, valueTypes);
      valueTypes.set(name, type);
      declarations.push(`let ${name}: ${type}`);
      output.push(`${indent}${name} = ${expression};`);
      continue;
    }
    if (
      inMain &&
      trimmed &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('/*') &&
      !trimmed.startsWith('*') &&
      !/[{}]$/.test(trimmed) &&
      !trimmed.endsWith(';')
    ) {
      output.push(`${line};`);
    } else {
      output.push(line);
    }
  }
  return output.join('\n');
}

function repairPxslLocals(source) {
  return source;
}

export function transpilePxsl(source) {
  const startedAt = performance.now();
  const result = PXSLTranspiler.transpile(makePxslPreviewFriendly(source));
  if (!result.vs || !result.fs) {
    throw new Error('A previewable PXSL shader needs both @vertex and @fragment stages.');
  }

  return {
    name: result.name,
    vs: toWebGL2(repairPxslLocals(result.vs), 'vertex'),
    fs: toWebGL2(repairPxslLocals(result.fs), 'fragment'),
    transpileMs: performance.now() - startedAt,
  };
}

function compileProgram(gl, vertexSource, fragmentSource) {
  const compileStage = (type, source, label) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error(`Could not create ${label} shader.`);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || 'Unknown compile error';
      gl.deleteShader(shader);
      throw new Error(`${label}: ${message}`);
    }
    return shader;
  };

  const vertexShader = compileStage(gl.VERTEX_SHADER, vertexSource, 'Vertex');
  let fragmentShader;
  let program;
  try {
    fragmentShader = compileStage(gl.FRAGMENT_SHADER, fragmentSource, 'Fragment');
    program = gl.createProgram();
    if (!program) throw new Error('Could not create shader program.');
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Link: ${gl.getProgramInfoLog(program) || 'Unknown link error'}`);
    }
    return program;
  } catch (error) {
    if (program) gl.deleteProgram(program);
    throw error;
  } finally {
    gl.deleteShader(vertexShader);
    if (fragmentShader) gl.deleteShader(fragmentShader);
  }
}

function createPreviewTexture(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

  const pixels = new Uint8Array(16 * 16 * 4);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const i = (y * 16 + x) * 4;
      const checker = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0;
      const ring = Math.sin(Math.hypot(x - 7.5, y - 7.5) * 1.25) > 0;
      pixels[i] = checker ? 235 : ring ? 45 : 20;
      pixels[i + 1] = checker ? 180 : ring ? 125 : 55;
      pixels[i + 2] = checker ? 80 : ring ? 220 : 140;
      pixels[i + 3] = 255;
    }
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 16, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return texture;
}

function uniformDefault(name, type) {
  const lowerName = name.toLowerCase();
  if (type === 'mat4') return IDENTITY_4;
  if (type === 'mat3') return IDENTITY_3;
  if (type === 'sampler2D' || type === 'samplerCube') return 0;
  if (type === 'int' || type === 'bool') return 1;
  if (type === 'vec2') return [1, 1];
  if (type === 'vec3') {
    if (lowerName.includes('water')) return [0.18, 0.48, 0.88];
    if (lowerName.includes('glow') || lowerName.includes('fire')) return [1, 0.68, 0.2];
    if (lowerName.includes('color') || lowerName.includes('tint')) return [0.9, 0.65, 0.3];
    return [0.8, 0.8, 0.8];
  }
  if (type === 'vec4') return [0.9, 0.65, 0.3, 1];
  if (type === 'float') {
    if (lowerName.includes('amplitude')) return 0.12;
    if (lowerName.includes('transparency')) return 0.35;
    if (lowerName.includes('intensity') || lowerName.includes('reflectivity')) return 0.65;
    if (lowerName.includes('speed')) return 1;
    return 1;
  }
  return null;
}

function setUniform(gl, program, name, type, value) {
  const location = gl.getUniformLocation(program, name);
  if (location === null) return;
  if (type === 'mat4') gl.uniformMatrix4fv(location, false, value);
  else if (type === 'mat3') gl.uniformMatrix3fv(location, false, value);
  else if (type === 'sampler2D' || type === 'int' || type === 'bool') {
    gl.uniform1i(location, value);
  } else if (type === 'vec2') gl.uniform2fv(location, value);
  else if (type === 'vec3') gl.uniform3fv(location, value);
  else if (type === 'vec4') gl.uniform4fv(location, value);
  else if (type === 'float') gl.uniform1f(location, value);
}

function setConstantAttribute(gl, program, name, values) {
  const location = gl.getAttribLocation(program, name);
  if (location < 0) return;
  gl.disableVertexAttribArray(location);
  if (values.length === 2) gl.vertexAttrib2fv(location, values);
  else if (values.length === 3) gl.vertexAttrib3fv(location, values);
  else gl.vertexAttrib4fv(location, values);
}

/** Create a live, animated PXSL preview using Mushu Flow's WebGL2 loop. */
export function createPxslPreview(canvas, source, uniformOverridesRef = null) {
  const compiled = transpilePxsl(source);
  const runtime = flow(canvas);
  if (!runtime) throw new Error('WebGL2 is not available for shader preview.');

  let program = null;
  let vertexBuffer = null;
  let texture = null;
  let compileMs = 0;
  const discoveredUniforms = [];

  const plugin = {
    init(ctx) {
      const compileStartedAt = performance.now();
      program = compileProgram(ctx.gl, compiled.vs, compiled.fs);
      compileMs = performance.now() - compileStartedAt;

      const gl = ctx.gl;
      const positions = new Float32Array([
        -1, -1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, -1, 0, 1, 0, 0, 0, 1, 1, 1, 1, 1, -1, 1, 0, 0, 1,
        0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1,
      ]);
      vertexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
      texture = createPreviewTexture(gl);

      const attrs = [
        ['aVertexPosition', 3, 0],
        ['aTextureCoord', 2, 3 * 4],
        ['aVertexNormal', 3, 5 * 4],
        ['aVertexColor', 4, 8 * 4],
      ];
      gl.useProgram(program);
      for (const [name, size, offset] of attrs) {
        const location = gl.getAttribLocation(program, name);
        if (location < 0) continue;
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, VERTEX_STRIDE, offset);
      }
      setConstantAttribute(gl, program, 'aVertexTangent', [1, 0, 0, 1]);

      const uniforms = new Map();
      const declarations = `${compiled.vs}\n${compiled.fs}`.matchAll(
        /uniform\s+(float|int|bool|vec2|vec3|vec4|mat3|mat4|sampler2D|samplerCube)\s+(\w+)/g
      );
      for (const [, type, name] of declarations) uniforms.set(name, type);
      for (const [name, type] of uniforms) {
        if (name === 'uTime' || name === 'uResolution') continue;
        const defVal = uniformDefault(name, type);
        setUniform(gl, program, name, type, defVal);
        if (['float', 'int', 'bool', 'vec3'].includes(type)) {
          discoveredUniforms.push({ name, type, defaultValue: defVal });
        }
      }
      if (uniforms.has('uTexture')) setUniform(gl, program, 'uTexture', 'sampler2D', 0);
      if (uniforms.has('uDiffuseMap')) setUniform(gl, program, 'uDiffuseMap', 'sampler2D', 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.clearColor(0.035, 0.045, 0.08, 1);
    },
    render(ctx) {
      const gl = ctx.gl;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      setUniform(gl, program, 'uTime', 'float', ctx.time);
      setUniform(gl, program, 'uResolution', 'vec2', [ctx.width, ctx.height]);
      if (uniformOverridesRef?.current) {
        for (const { name, type } of discoveredUniforms) {
          if (name in uniformOverridesRef.current) {
            setUniform(gl, program, name, type, uniformOverridesRef.current[name]);
          }
        }
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy(ctx) {
      if (program) ctx.gl.deleteProgram(program);
      if (vertexBuffer) ctx.gl.deleteBuffer(vertexBuffer);
      if (texture) ctx.gl.deleteTexture(texture);
      program = null;
      vertexBuffer = null;
      texture = null;
    },
  };

  try {
    runtime.use(plugin).go();
  } catch (error) {
    runtime.destroy();
    throw error;
  }

  return {
    transpileMs: compiled.transpileMs,
    compileMs,
    uniforms: discoveredUniforms,
    destroy: () => runtime.destroy(),
  };
}
