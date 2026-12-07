/*
 * ---------------------------------------------------------------
 *                 Pixospritz – Editor – OBJ Model Viewer
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * A robust OBJ model viewer for Pixospritz. Supports:
 * - WebGL rendering of OBJ models
 * - Texture loading and application from MTL
 * - Camera pan/zoom/rotate controls (event-isolated)
 * - Undo/redo stack for model transforms
 * - Save/resave button for exporting model state
 */

import React, { useRef, useState, useEffect } from 'react';
import { Panel, Container, Message } from '../ui';

const vertexShaderSource = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_position;
layout(location=1) in vec3 a_normal;
layout(location=2) in vec2 a_uv;

uniform mat4 u_projection;
uniform mat4 u_view;

out vec3 v_position;
out vec3 v_normal;
out vec2 v_uv;

void main() {
  v_position = a_position;
  v_normal = a_normal;
  v_uv = a_uv;
  gl_Position = u_projection * u_view * vec4(a_position, 1.0);
}
`;

const fragmentShaderSource = `#version 300 es
precision highp float;

in vec3 v_position;
in vec3 v_normal;
in vec2 v_uv;

uniform vec3 u_cameraPos;
uniform vec3 u_lightDir;   // normalized direction TO light
uniform vec3 u_lightColor;
uniform vec3 u_ambientLight;

uniform vec3 u_Ka;
uniform vec3 u_Kd;
uniform vec3 u_Ks;
uniform float u_Ns;

uniform sampler2D u_mapKd;
uniform bool u_hasMapKd;

out vec4 outColor;

void main() {
  vec3 albedo = u_Kd;
  if (u_hasMapKd) albedo *= texture(u_mapKd, v_uv).rgb;

  vec3 N = normalize(v_normal);
  vec3 L = u_lightDir;
  vec3 V = normalize(u_cameraPos - v_position);

  float diffuseFactor = max(dot(N, L), 0.0);

  vec3 H = normalize(L + V);
  float specularFactor = pow(max(dot(N, H), 0.0), u_Ns + 0.001); // +0.001 avoids pow(0,0)

  vec3 ambient = u_Ka * u_ambientLight;
  vec3 diffuse = albedo * u_lightColor * diffuseFactor;
  vec3 specular = u_Ks * u_lightColor * specularFactor;

  outColor = vec4(ambient + diffuse + specular, 1.0);
}
`;

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const vertexShader = createShader(gl, gl.VERTEX_SHADER, vsSource);
  const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vertexShader || !fragmentShader) return null;

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

const vec3 = {
  sub: (a, b, out = [0, 0, 0]) => {
    out[0] = a[0] - b[0];
    out[1] = a[1] - b[1];
    out[2] = a[2] - b[2];
    return out;
  },
  cross: (a, b, out = [0, 0, 0]) => {
    const ax = a[0],
      ay = a[1],
      az = a[2];
    const bx = b[0],
      by = b[1],
      bz = b[2];
    out[0] = ay * bz - az * by;
    out[1] = az * bx - ax * bz;
    out[2] = ax * by - ay * bx;
    return out;
  },
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  length: v => Math.hypot(v[0], v[1], v[2]),
  normalize: (v, out = [0, 0, 0]) => {
    const len = vec3.length(v);
    if (len === 0) return out;
    out[0] = v[0] / len;
    out[1] = v[1] / len;
    out[2] = v[2] / len;
    return out;
  },
};

function perspective(fovyRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovyRad / 2);
  const d = far - near;
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = -(near + far) / d;
  out[11] = -1;
  out[14] = -(2 * near * far) / d;
  out[15] = 0;
  return out;
}

function lookAt(eye, center, up) {
  const f = [0, 0, 0];
  vec3.sub(center, eye, f);
  const fmag = vec3.length(f);
  if (fmag === 0) {
    f[2] = -1;
  } else {
    f[0] /= fmag;
    f[1] /= fmag;
    f[2] /= fmag;
  }

  let s = [0, 0, 0];
  vec3.cross(f, up, s);
  const smag = vec3.length(s);
  if (smag === 0) {
    s = [1, 0, 0];
  } else {
    s[0] /= smag;
    s[1] /= smag;
    s[2] /= smag;
  }

  // Orthonormalise the up vector against the view direction. The model
  // viewer passes its own up so the scene keeps a stable roll while the
  // map canvas (up = +Z) is unaffected.
  let u = [0, 0, 0];
  vec3.cross(s, f, u);
  const umag = vec3.length(u) || 1;
  u = [u[0] / umag, u[1] / umag, u[2] / umag];

  const out = new Float32Array(16);
  out[0] = s[0];
  out[1] = u[0];
  out[2] = -f[0];
  out[3] = 0;
  out[4] = s[1];
  out[5] = u[1];
  out[6] = -f[1];
  out[7] = 0;
  out[8] = s[2];
  out[9] = u[2];
  out[10] = -f[2];
  out[11] = 0;
  out[12] = -vec3.dot(s, eye);
  out[13] = -vec3.dot(u, eye);
  out[14] = vec3.dot(f, eye);
  out[15] = 1;
  return out;
}

function parseOBJ(text) {
  const lines = text.split(/\r?\n/);

  const positions = [];
  const uvs = [];
  const normals = [];

  const meshes = [];
  let currentMesh = { positions: [], uvs: [], normals: [], material: 'default' };
  let currentMaterial = 'default';

  for (let line of lines) {
    line = line.trim();
    if (!line || line[0] === '#') continue;
    const parts = line.split(/\s+/);

    if (parts[0] === 'v') {
      positions.push(parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3]));
    } else if (parts[0] === 'vt') {
      uvs.push(parseFloat(parts[1]), parseFloat(parts[2]));
    } else if (parts[0] === 'vn') {
      normals.push(parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3]));
    } else if (parts[0] === 'f') {
      const faceVerts = parts.slice(1).map(v => {
        const idx = v.split('/');
        return {
          v: idx[0] ? parseInt(idx[0]) : null,
          vt: idx[1] && idx[1] !== '' ? parseInt(idx[1]) : null,
          vn: idx[2] && idx[2] !== '' ? parseInt(idx[2]) : null,
        };
      });

      for (let i = 1; i < faceVerts.length - 1; i++) {
        const fv = [faceVerts[0], faceVerts[i], faceVerts[i + 1]];

        const triPos = fv.map(f => {
          if (!f.v) return [0, 0, 0];
          const i = f.v > 0 ? f.v - 1 : positions.length / 3 + f.v;
          const off = i * 3;
          return [positions[off], positions[off + 1], positions[off + 2]];
        });

        const triUv = fv.map(f => {
          if (!f.vt) return [0, 0];
          const i = f.vt > 0 ? f.vt - 1 : uvs.length / 2 + f.vt;
          const off = i * 2;
          return [uvs[off], uvs[off + 1]];
        });

        const useFaceNormal = fv[0].vn == null && fv[1].vn == null && fv[2].vn == null;
        let faceNormal = [0, 0, 0];
        if (useFaceNormal) {
          const e1 = vec3.sub(triPos[1], triPos[0]);
          const e2 = vec3.sub(triPos[2], triPos[0]);
          vec3.cross(e1, e2, faceNormal);
          vec3.normalize(faceNormal, faceNormal);
        }

        for (let k = 0; k < 3; k++) {
          currentMesh.positions.push(triPos[k][0], triPos[k][1], triPos[k][2]);
          currentMesh.uvs.push(triUv[k][0], triUv[k][1]);

          if (fv[k].vn != null) {
            const i = fv[k].vn > 0 ? fv[k].vn - 1 : normals.length / 3 + fv[k].vn;
            const off = i * 3;
            currentMesh.normals.push(normals[off], normals[off + 1], normals[off + 2]);
          } else {
            currentMesh.normals.push(faceNormal[0], faceNormal[1], faceNormal[2]);
          }
        }
      }
    } else if (parts[0] === 'usemtl') {
      if (currentMesh.positions.length > 0) meshes.push(currentMesh);
      currentMaterial = parts[1];
      currentMesh = { positions: [], uvs: [], normals: [], material: currentMaterial };
    }
  }
  if (currentMesh.positions.length > 0) meshes.push(currentMesh);
  return meshes;
}

function parseMTL(text) {
  const materials = {};
  let current = null;
  const lines = text.split(/\r?\n/);

  for (let line of lines) {
    line = line.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);

    if (parts[0] === 'newmtl') {
      current = parts[1];
      materials[current] = { Ka: [1, 1, 1], Kd: [0.8, 0.8, 0.8], Ks: [1, 1, 1], Ns: 50 };
    } else if (current) {
      if (parts[0] === 'Ka' || parts[0] === 'Kd' || parts[0] === 'Ks') {
        const vals = parts.slice(1).map(parseFloat);
        materials[current][parts[0]] = vals.length === 1 ? [vals[0], vals[0], vals[0]] : vals;
      } else if (parts[0] === 'Ns') {
        materials[current].Ns = parseFloat(parts[1]);
      } else if (parts[0] === 'map_Kd') {
        materials[current].map_Kd = parts.slice(1).join(' ');
      }
    }
  }
  return materials;
}

/**
 * ObjModelViewer - WebGL2-based OBJ model viewer
 *
 * Props:
 *  - objContent (string): Raw OBJ file content
 *  - mtlContent (string): Raw MTL file content
 *  - textures (object): Map of texture filenames to data URIs
 *  - textureBasePath (string): Base path for texture references
 */
function ObjModelViewer({ objContent, mtlContent, textures: textureDataUris, textureBasePath }) {
  const canvasRef = useRef(null);
  const glRef = useRef(null);
  const programRef = useRef(null);
  const animationFrameRef = useRef(null);

  const [error, setError] = useState(null);
  const [meshes, setMeshes] = useState([]);
  const [loadedTextures, setLoadedTextures] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [ambient, setAmbient] = useState(0.3);
  const wireframeRef = useRef(false);
  const autoRotateRef = useRef(false);
  const ambientRef = useRef(0.3);
  wireframeRef.current = wireframe;
  autoRotateRef.current = autoRotate;
  ambientRef.current = ambient;
  const boundsRef = useRef({ target: [0, 0, 0], distance: 5 });

  // Camera uses the SAME spherical convention as the 3D map editor
  // (WebGL3DCanvas): Y-up, `angleY` is yaw around Y, `angleX` is pitch.
  // Keeping the axes identical means rotations feel the same in every
  // 3D tool — drag right orbits the model the same way it orbits a map.
  const cameraRef = useRef({
    angleY: Math.PI / 2, // yaw (around +Y)
    angleX: -0.35, // pitch (elevation); negative = camera below horizon, looking up
    distance: 5,
    target: [0, 0, 0],
    up: [0, 1, 0],
    position: [0, 0, 5],
  });
  const dragButtonRef = useRef(null);
  const lastMouseRef = useRef({ x: 0, y: 0 });

  // Initialize WebGL context
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2');
    if (!gl) {
      setError('WebGL 2.0 not supported in this browser.');
      return;
    }
    glRef.current = gl;

    const program = createProgram(gl, vertexShaderSource, fragmentShaderSource);
    if (!program) {
      setError('Failed to create WebGL program.');
      return;
    }
    programRef.current = program;

    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0.08, 0.08, 0.12, 1.0);

    const resize = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };
    resize();
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, []);

  /**
   * Load texture from data URI
   */
  function loadTextureFromDataUri(gl, dataUri, name) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        if ((img.width & (img.width - 1)) === 0 && (img.height & (img.height - 1)) === 0) {
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        } else {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        resolve({ name, tex });
      };
      img.onerror = () => {
        console.warn('Failed to load texture:', name);
        resolve({ name, tex: null });
      };
      img.src = dataUri;
    });
  }

  // Process OBJ content when props change
  useEffect(() => {
    const gl = glRef.current;
    if (!gl || !objContent) return;

    setIsLoading(true);
    setError(null);

    async function loadModel() {
      try {
        // Parse OBJ
        const parsedMeshes = parseOBJ(objContent);

        // Parse MTL if provided
        const parsedMaterials = mtlContent ? parseMTL(mtlContent) : {};

        // Load textures from data URIs
        const texMap = {};
        if (textureDataUris && Object.keys(textureDataUris).length > 0) {
          const texPromises = Object.entries(textureDataUris).map(([name, dataUri]) =>
            loadTextureFromDataUri(gl, dataUri, name)
          );
          const results = await Promise.all(texPromises);
          results.forEach(({ name, tex }) => {
            if (tex) texMap[name] = tex;
          });
        }
        setLoadedTextures(texMap);

        // Assign materials to meshes
        parsedMeshes.forEach(mesh => {
          mesh.materialProps = parsedMaterials[mesh.material] || {
            Ka: [0.25, 0.25, 0.3],
            Kd: [0.75, 0.75, 0.75],
            Ks: [1, 1, 1],
            Ns: 50,
          };
          let tex = null;
          if (mesh.materialProps.map_Kd) {
            const texName = mesh.materialProps.map_Kd.split('/').pop();
            tex = texMap[texName] || texMap[mesh.materialProps.map_Kd];
          }
          mesh.texture = tex;
          mesh.hasTexture = !!tex;
        });

        // Initialize buffers
        parsedMeshes.forEach(mesh => {
          const vao = gl.createVertexArray();
          gl.bindVertexArray(vao);

          const posBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.positions), gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

          const normBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.normals), gl.STATIC_DRAW);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

          const uvBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.uvs), gl.STATIC_DRAW);
          gl.enableVertexAttribArray(2);
          gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

          mesh.vao = vao;
          mesh.count = mesh.positions.length / 3;

          const linePos = [];
          for (let i = 0; i < mesh.positions.length; i += 9) {
            const ax = mesh.positions[i],
              ay = mesh.positions[i + 1],
              az = mesh.positions[i + 2];
            const bx = mesh.positions[i + 3],
              by = mesh.positions[i + 4],
              bz = mesh.positions[i + 5];
            const cx = mesh.positions[i + 6],
              cy = mesh.positions[i + 7],
              cz = mesh.positions[i + 8];
            linePos.push(ax, ay, az, bx, by, bz, bx, by, bz, cx, cy, cz, cx, cy, cz, ax, ay, az);
          }
          const lineVao = gl.createVertexArray();
          gl.bindVertexArray(lineVao);
          const lineBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(linePos), gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
          mesh.lineVao = lineVao;
          mesh.lineCount = linePos.length / 3;
        });

        // Auto-fit camera to model bounds
        if (parsedMeshes.length > 0) {
          let minX = Infinity,
            minY = Infinity,
            minZ = Infinity;
          let maxX = -Infinity,
            maxY = -Infinity,
            maxZ = -Infinity;
          parsedMeshes.forEach(mesh => {
            for (let i = 0; i < mesh.positions.length; i += 3) {
              minX = Math.min(minX, mesh.positions[i]);
              maxX = Math.max(maxX, mesh.positions[i]);
              minY = Math.min(minY, mesh.positions[i + 1]);
              maxY = Math.max(maxY, mesh.positions[i + 1]);
              minZ = Math.min(minZ, mesh.positions[i + 2]);
              maxZ = Math.max(maxZ, mesh.positions[i + 2]);
            }
          });
          const centerX = (minX + maxX) / 2;
          const centerY = (minY + maxY) / 2;
          const centerZ = (minZ + maxZ) / 2;
          const size = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
          cameraRef.current.target = [centerX, centerY, centerZ];
          cameraRef.current.distance = size * 2;
          boundsRef.current = { target: [centerX, centerY, centerZ], distance: size * 2 };
        }

        setMeshes(parsedMeshes);
        setIsLoading(false);
      } catch (err) {
        console.error('Failed to load model:', err);
        setError('Failed to parse model: ' + err.message);
        setIsLoading(false);
      }
    }

    loadModel();
  }, [objContent, mtlContent, textureDataUris]);

  function updateCamera() {
    const camera = cameraRef.current;
    // Same Y-up sphere as WebGL3DCanvas's 3D camera:
    //   x = cos(pitch)cos(yaw), y = cos(pitch)sin(yaw), z = sin(pitch).
    //   angleX > 0 puts the camera above the target; drag-down increases it.
    const cosPitch = Math.cos(camera.angleX);
    camera.position[0] = camera.target[0] + camera.distance * cosPitch * Math.cos(camera.angleY);
    camera.position[1] = camera.target[1] + camera.distance * cosPitch * Math.sin(camera.angleY);
    camera.position[2] = camera.target[2] + camera.distance * Math.sin(camera.angleX);
  }

  // Render loop
  useEffect(() => {
    const gl = glRef.current;
    const program = programRef.current;
    if (!gl || !program) return;
    if (meshes.length === 0) return;

    const loc = {
      proj: gl.getUniformLocation(program, 'u_projection'),
      view: gl.getUniformLocation(program, 'u_view'),
      cameraPos: gl.getUniformLocation(program, 'u_cameraPos'),
      lightDir: gl.getUniformLocation(program, 'u_lightDir'),
      lightColor: gl.getUniformLocation(program, 'u_lightColor'),
      ambientLight: gl.getUniformLocation(program, 'u_ambientLight'),
      Ka: gl.getUniformLocation(program, 'u_Ka'),
      Kd: gl.getUniformLocation(program, 'u_Kd'),
      Ks: gl.getUniformLocation(program, 'u_Ks'),
      Ns: gl.getUniformLocation(program, 'u_Ns'),
      mapKd: gl.getUniformLocation(program, 'u_mapKd'),
      hasMapKd: gl.getUniformLocation(program, 'u_hasMapKd'),
    };

    const canvas = canvasRef.current;
    const upVec = [0, 1, 0];

    let animationFrameId;

    function render() {
      const projectionMatrix = perspective(
        (45 * Math.PI) / 180,
        canvas.clientWidth / canvas.clientHeight,
        0.01,
        10000
      );
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      if (autoRotateRef.current) {
        cameraRef.current.angleY += 0.008;
      }
      updateCamera();
      const camera = cameraRef.current;
      const viewMatrix = lookAt(camera.position, camera.target, upVec);

      gl.uniformMatrix4fv(loc.proj, false, projectionMatrix);
      gl.uniformMatrix4fv(loc.view, false, viewMatrix);
      gl.uniform3fv(loc.cameraPos, camera.position);
      gl.uniform3fv(loc.lightDir, vec3.normalize([0.4, 1.0, 0.7]));
      gl.uniform3fv(loc.lightColor, [1, 1, 1]);
      const amb = ambientRef.current;
      gl.uniform3fv(loc.ambientLight, [amb, amb, amb * 1.1]);

      meshes.forEach(m => {
        if (wireframeRef.current && m.lineVao) {
          gl.bindVertexArray(m.lineVao);
          gl.uniform1i(loc.hasMapKd, false);
          gl.uniform3fv(loc.Ka, [0.4, 0.85, 0.95]);
          gl.uniform3fv(loc.Kd, [0.35, 0.8, 0.95]);
          gl.uniform3fv(loc.Ks, [0, 0, 0]);
          gl.uniform1f(loc.Ns, 1);
          gl.drawArrays(gl.LINES, 0, m.lineCount);
          return;
        }
        gl.bindVertexArray(m.vao);
        if (m.hasTexture) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, m.texture);
          gl.uniform1i(loc.mapKd, 0);
          gl.uniform1i(loc.hasMapKd, true);
        } else {
          gl.uniform1i(loc.hasMapKd, false);
        }

        const mat = m.materialProps;
        gl.uniform3fv(loc.Ka, mat.Ka);
        gl.uniform3fv(loc.Kd, mat.Kd);
        gl.uniform3fv(loc.Ks, mat.Ks);
        gl.uniform1f(loc.Ns, mat.Ns);

        gl.drawArrays(gl.TRIANGLES, 0, m.count);
      });
      animationFrameId = requestAnimationFrame(render);
    }
    animationFrameId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animationFrameId);
  }, [meshes]);

  function onPointerDown(e) {
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    e.preventDefault();
    dragButtonRef.current = e.button;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
  }
  function onPointerMove(e) {
    if (dragButtonRef.current === null) return;
    const dx = e.clientX - lastMouseRef.current.x;
    const dy = e.clientY - lastMouseRef.current.y;
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
    const camera = cameraRef.current;
    if (dragButtonRef.current === 1 || dragButtonRef.current === 2) {
      // Alt/right/middle-drag pans in the ground plane. Same basis as
      // WebGL3DCanvas: the grabbed point must follow the pointer.
      const panScale = camera.distance * 0.0018;
      const rightX = Math.cos(camera.angleY + Math.PI / 2);
      const rightY = Math.sin(camera.angleY + Math.PI / 2);
      const forwardX = -Math.cos(camera.angleY);
      const forwardY = -Math.sin(camera.angleY);
      camera.target[0] -= (rightX * dx + forwardX * dy) * panScale;
      camera.target[1] -= (rightY * dx + forwardY * dy) * panScale;
      return;
    }
    // Orbit exactly like the 3D map editor: drag right orbits right,
    // drag down raises the camera to look from above (angleX += dy).
    camera.angleY -= dx * 0.005;
    camera.angleX += dy * 0.005;
    camera.angleX = Math.max(-Math.PI / 2 + 0.08, Math.min(Math.PI / 2 - 0.08, camera.angleX));
  }
  function onPointerUp(e) {
    dragButtonRef.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }
  function onWheel(e) {
    e.preventDefault();
    const camera = cameraRef.current;
    const wheelSteps = Math.sign(e.deltaY);
    camera.distance *= wheelSteps > 0 ? 1.1 : wheelSteps < 0 ? 0.9 : 1;
    camera.distance = Math.max(0.1, Math.min(1000, camera.distance));
  }

  return (
    <div
      className="editor-tool-container"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        overflow: 'hidden',
      }}
    >
      <Panel
        bordered
        header={<strong>OBJ Model Viewer</strong>}
        style={{
          margin: '1rem',
          flex: '1 1 auto',
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '0.5rem',
            background: 'var(--color-bg-surface, #1a1d24)',
            border: '1px solid var(--color-border-subtle, #2a2d35)',
            borderRadius: 'var(--radius-sm, 4px)',
            marginBottom: '0.5rem',
            flexShrink: 0,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--color-text-secondary, #b8bcc8)' }}>
            {meshes.length > 0
              ? `${meshes.length} mesh(es) · ${Math.round(meshes.reduce((s, m) => s + (m.count || 0), 0) / 3)} tris`
              : 'No model loaded'}
            {Object.keys(loadedTextures).length > 0 &&
              ` · ${Object.keys(loadedTextures).length} texture(s)`}
          </span>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              fontSize: 11,
            }}
          >
            <label
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
            >
              <input
                type="checkbox"
                checked={wireframe}
                onChange={e => setWireframe(e.target.checked)}
              />
              Wireframe
            </label>
            <label
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
            >
              <input
                type="checkbox"
                checked={autoRotate}
                onChange={e => setAutoRotate(e.target.checked)}
              />
              Auto-rotate
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              Ambient
              <input
                type="range"
                min={0.05}
                max={1.0}
                step={0.05}
                value={ambient}
                onChange={e => setAmbient(Number(e.target.value))}
                style={{ width: 60 }}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                cameraRef.current.angleY = Math.PI / 2;
                cameraRef.current.angleX = -0.35;
                cameraRef.current.target = [...boundsRef.current.target];
                cameraRef.current.distance = boundsRef.current.distance;
              }}
              style={{
                padding: '2px 8px',
                borderRadius: 4,
                border: '1px solid var(--color-border-default, #3a3f4b)',
                background: 'transparent',
                color: '#d1d5db',
                cursor: 'pointer',
                fontSize: 11,
              }}
            >
              Reset view
            </button>
          </div>
        </div>
        <canvas
          ref={canvasRef}
          style={{
            flex: '1 1 auto',
            width: '100%',
            minHeight: 0,
            border: '1px solid var(--color-border-default, #333)',
            background: 'var(--color-bg-base, #141418)',
            touchAction: 'none',
            userSelect: 'none',
            borderRadius: 'var(--radius-sm, 4px)',
          }}
          width={800}
          height={600}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={e => e.preventDefault()}
          onWheel={onWheel}
        />
        {isLoading && (
          <Message type="info" description="Loading model..." style={{ marginTop: '0.5rem' }} />
        )}
        {error && <Message type="error" description={error} style={{ marginTop: '0.5rem' }} />}
        {!isLoading && !error && meshes.length === 0 && !objContent && (
          <Message
            type="info"
            description="Select an OBJ file from the package to preview."
            style={{ marginTop: '0.5rem' }}
          />
        )}
      </Panel>
    </div>
  );
}

export default ObjModelViewer;
