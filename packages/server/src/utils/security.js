/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Server – Security Utilities
 * Security utilities for the WebSocket server including:
 * - Rate limiting
 * - Input validation
 * - Message sanitization
 */

/**
 * Rate limiter for WebSocket connections.
 * Prevents clients from overwhelming the server with too many messages.
 */
export class RateLimiter {
  /**
   * @param {number} maxRequests - Maximum requests allowed in the time window
   * @param {number} windowMs - Time window in milliseconds
   */
  constructor(maxRequests = 60, windowMs = 1000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    /** @type {Map<string, {count: number, windowStart: number}>} */
    this.clients = new Map();

    // Clean up old entries periodically
    this.cleanupInterval = setInterval(() => this.cleanup(), 60000);
    this.cleanupInterval.unref?.();
  }

  /**
   * Check if a client is allowed to make a request
   * @param {string} clientId - Unique client identifier
   * @returns {{allowed: boolean, retryAfter?: number}} Result with retry info
   */
  check(clientId) {
    const now = Date.now();
    let client = this.clients.get(clientId);

    if (!client) {
      client = { count: 1, windowStart: now };
      this.clients.set(clientId, client);
      return { allowed: true };
    }

    // Check if we're in a new window
    if (now - client.windowStart >= this.windowMs) {
      client.count = 1;
      client.windowStart = now;
      return { allowed: true };
    }

    // Increment count and check limit
    client.count++;

    if (client.count > this.maxRequests) {
      const retryAfter = this.windowMs - (now - client.windowStart);
      return { allowed: false, retryAfter };
    }

    return { allowed: true };
  }

  /**
   * Remove a client from tracking (on disconnect)
   * @param {string} clientId
   */
  remove(clientId) {
    this.clients.delete(clientId);
  }

  /**
   * Clean up old client entries
   */
  cleanup() {
    const now = Date.now();
    const oldThreshold = now - this.windowMs * 10;

    for (const [clientId, client] of this.clients) {
      if (client.windowStart < oldThreshold) {
        this.clients.delete(clientId);
      }
    }
  }

  /**
   * Destroy the rate limiter (cleanup interval)
   */
  destroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
  }
}

/**
 * Message validator for WebSocket payloads.
 * Ensures messages conform to expected schemas.
 */
export class MessageValidator {
  constructor() {
    // Define expected message schemas
    this.schemas = {
      'load-zone': {
        required: ['zoneId'],
        properties: {
          zoneId: { type: 'string', maxLength: 256 },
          zip: { type: 'string', maxLength: 256 },
        },
      },
      'join-zone': {
        required: ['zoneId'],
        properties: {
          zoneId: { type: 'string', maxLength: 256 },
        },
      },
      'zone-state': {
        required: ['zoneId'],
        properties: {
          zoneId: { type: 'string', maxLength: 256 },
          state: { type: 'object' },
        },
      },
      'zone-state-request': {
        required: ['zoneId'],
        properties: {
          zoneId: { type: 'string', maxLength: 256 },
        },
      },
      'update-avatar': {
        required: ['avatar'],
        properties: {
          avatar: {
            type: 'object',
            properties: {
              position: { type: 'object' },
              direction: { type: 'string', maxLength: 32 },
              animation: { type: 'string', maxLength: 64 },
              sprite: { type: 'string', maxLength: 256 },
            },
          },
        },
      },
      action: {
        required: [],
        properties: {
          // Accepts both the legacy `actionType` and the client's `action` field
          actionType: { type: 'string', maxLength: 64 },
          action: { type: 'string', maxLength: 64 },
          spriteId: { type: 'string', maxLength: 256 },
          target: { type: 'string', maxLength: 256 },
          data: { type: 'object' },
          params: { type: 'object' },
        },
      },
      'turn-command-batch': {
        required: [],
        properties: {
          turnId: { type: 'string', maxLength: 128 },
          commands: { type: 'array' },
        },
      },
      'turn-commit': {
        required: [],
        properties: {
          turnId: { type: 'string', maxLength: 128 },
          hash: { type: 'string', maxLength: 128 },
        },
      },
      'session-vote': {
        required: [],
        properties: {
          pollId: { type: 'string', maxLength: 128 },
          choice: { type: 'string', maxLength: 128 },
        },
      },
      'shared-data-upload': {
        required: [],
        properties: {
          collection: { type: 'string', maxLength: 128 },
          key: { type: 'string', maxLength: 128 },
          data: { type: 'object' },
        },
      },
      'shared-data-list': {
        required: [],
        properties: {
          collection: { type: 'string', maxLength: 128 },
          limit: { type: 'number' },
        },
      },
      'custom-event': {
        required: [],
        properties: {
          name: { type: 'string', maxLength: 128 },
          event: { type: 'string', maxLength: 128 },
          data: { type: 'object' },
        },
      },
      'chat-message': {
        required: ['text'],
        properties: {
          text: { type: 'string', maxLength: 300 },
          sender: { type: 'string', maxLength: 64 },
          channel: { type: 'string', maxLength: 32 },
          style: { type: 'string', maxLength: 24 },
          zoneId: { type: 'string', maxLength: 256 },
        },
      },
      'speech-bubble': {
        required: ['text'],
        properties: {
          spriteId: { type: 'string', maxLength: 64 },
          text: { type: 'string', maxLength: 300 },
          duration: { type: 'number' },
          style: { type: 'string', maxLength: 24 },
          zoneId: { type: 'string', maxLength: 256 },
        },
      },
      'create-session': {
        required: ['zoneId'],
        properties: {
          zoneId: { type: 'string', maxLength: 256 },
          title: { type: 'string', maxLength: 256 },
          description: { type: 'string', maxLength: 2000 },
        },
      },
      'join-session': {
        required: ['sessionId'],
        properties: {
          sessionId: { type: 'string', maxLength: 256 },
          role: { type: 'string', maxLength: 32 },
        },
      },
      'leave-session': { required: [], properties: {} },
      'end-session': { required: [], properties: {} },
      'list-sessions': { required: [], properties: {} },
      'session-commentary': {
        required: ['text'],
        properties: {
          text: { type: 'string', maxLength: 2000 },
        },
      },
      'session-cue': {
        required: ['cue'],
        properties: {
          cue: { type: 'object' },
        },
      },
      'session-role': {
        required: ['targetClientId', 'role'],
        properties: {
          targetClientId: { type: 'string', maxLength: 256 },
          role: { type: 'string', maxLength: 32 },
        },
      },
      'create-lobby': {
        required: [],
        properties: {
          name: { type: 'string', maxLength: 80 },
          title: { type: 'string', maxLength: 80 },
          zoneId: { type: 'string', maxLength: 128 },
          gameId: { type: 'string', maxLength: 96 },
          visibility: { type: 'string', maxLength: 16 },
          joinCode: { type: 'string', maxLength: 16 },
          maxPlayers: { type: 'number' },
          metadata: { type: 'object' },
        },
      },
      'join-lobby': {
        required: [],
        properties: {
          lobbyId: { type: 'string', maxLength: 128 },
          joinCode: { type: 'string', maxLength: 16 },
        },
      },
      'leave-lobby': { required: [], properties: {} },
      'list-lobbies': {
        required: [],
        properties: {
          zoneId: { type: 'string', maxLength: 128 },
          status: { type: 'string', maxLength: 32 },
          q: { type: 'string', maxLength: 128 },
        },
      },
      'lobby-ready': {
        required: [],
        properties: {},
      },
      'lobby-start': {
        required: [],
        properties: {
          zoneId: { type: 'string', maxLength: 128 },
        },
      },
      'lobby-kick': {
        required: ['targetClientId'],
        properties: {
          targetClientId: { type: 'string', maxLength: 256 },
          reason: { type: 'string', maxLength: 128 },
        },
      },
    };
  }

  /**
   * Validate a message against its schema
   * @param {string} type - Message type
   * @param {object} payload - Message payload
   * @returns {{valid: boolean, errors: string[]}}
   */
  validate(type, payload) {
    const errors = [];
    const schema = this.schemas[type];

    // Unknown message type
    if (!schema) {
      return { valid: false, errors: [`Unknown message type: ${type}`] };
    }

    // Payload must be a plain object (arrays/primitives would break `in` checks)
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      return { valid: false, errors: ['Payload must be an object'] };
    }

    // Check required fields
    for (const field of schema.required || []) {
      if (!(field in payload)) {
        errors.push(`Missing required field: ${field}`);
      }
    }

    // Validate property types and constraints
    for (const [key, constraints] of Object.entries(schema.properties || {})) {
      if (key in payload) {
        const value = payload[key];

        // Type check
        if (constraints.type === 'string') {
          if (typeof value !== 'string') {
            errors.push(`Field ${key} must be a string`);
          } else if (constraints.maxLength && value.length > constraints.maxLength) {
            errors.push(`Field ${key} exceeds maximum length of ${constraints.maxLength}`);
          }
        } else if (constraints.type === 'object') {
          if (typeof value !== 'object' || value === null || Array.isArray(value)) {
            errors.push(`Field ${key} must be an object`);
          }
        } else if (constraints.type === 'array') {
          if (!Array.isArray(value)) {
            errors.push(`Field ${key} must be an array`);
          }
        } else if (constraints.type === 'number') {
          if (typeof value !== 'number' || isNaN(value)) {
            errors.push(`Field ${key} must be a number`);
          }
        }
      }
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Sanitize a message payload to remove prototype pollution keys and cap string sizes
   * without double JSON serialization overhead.
   * @param {object} payload - Message payload
   * @returns {object} Sanitized payload
   */
  sanitize(payload) {
    const dangerous = new Set(['__proto__', 'constructor', 'prototype']);

    /**
     * Recursively clones and sanitizes values.
     * @param {*} value
     * @param {number} depth
     */
    function cleanValue(value, depth = 0) {
      if (depth > 16 || value === null || value === undefined) return value;
      if (typeof value === 'string') {
        let cleaned = value.slice(0, 10000);
        let prev;
        do {
          prev = cleaned;
          cleaned = cleaned
            .replace(/<\/?(?:script|iframe|object|embed|svg|math)\b[^>]*>/gi, '')
            .replace(/\b(?:javascript|vbscript):/gi, '')
            .replace(/\bon[a-z]+\s*=/gi, '');
        } while (cleaned !== prev);
        return cleaned;
      }
      if (typeof value !== 'object') return value;
      if (Array.isArray(value)) {
        return value.map(item => cleanValue(item, depth + 1));
      }
      const out = {};
      for (const [key, val] of Object.entries(value)) {
        if (dangerous.has(key)) continue;
        out[key] = cleanValue(val, depth + 1);
      }
      return out;
    }

    return cleanValue(payload, 0);
  }
}

/**
 * Connection tracker for monitoring and limiting connections.
 */
export class ConnectionTracker {
  /**
   * @param {number} maxConnectionsPerIp - Maximum connections from a single IP
   */
  constructor(maxConnectionsPerIp = 5) {
    this.maxConnectionsPerIp = maxConnectionsPerIp;
    /** @type {Map<string, Set<string>>} */
    this.ipToClients = new Map();
  }

  /**
   * Track a new connection
   * @param {string} clientId - Client identifier
   * @param {string} ip - Client IP address
   * @returns {boolean} Whether the connection is allowed
   */
  addConnection(clientId, ip) {
    let clients = this.ipToClients.get(ip);

    if (!clients) {
      clients = new Set();
      this.ipToClients.set(ip, clients);
    }

    if (clients.has(clientId)) {
      return true;
    }

    if (clients.size >= this.maxConnectionsPerIp) {
      return false;
    }

    clients.add(clientId);
    return true;
  }

  /**
   * Remove a connection
   * @param {string} clientId - Client identifier
   * @param {string} ip - Client IP address
   */
  removeConnection(clientId, ip) {
    const clients = this.ipToClients.get(ip);
    if (clients) {
      clients.delete(clientId);
      if (clients.size === 0) {
        this.ipToClients.delete(ip);
      }
    }
  }

  /**
   * Get connection count for an IP
   * @param {string} ip
   * @returns {number}
   */
  getConnectionCount(ip) {
    const clients = this.ipToClients.get(ip);
    return clients ? clients.size : 0;
  }
}

export default {
  RateLimiter,
  MessageValidator,
  ConnectionTracker,
};
