/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * TextScrollBox - A scrolling text box UI for dialogue.
 * Features: typewriter effect, animated borders, gradient backgrounds, speaker names.
 * Courtesy of https://stackoverflow.com/questions/44488996/create-a-scrollable-text-inside-canvas
 */
export class TextScrollBox {
  /**
   * Creates an instance of TextScrollBox.
   * @param {CanvasRenderingContext2D} ctx - The canvas context.
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.dirty = true; // indicates that variouse setting need update
    this.scrollY = 0;
    this.fontSize = 20;
    this.font = "'minecraftia', 'JetBrains Mono', ui-monospace, 'SF Mono', monospace";
    this.align = 'left';
    this.background = 'rgba(20, 30, 50, 0.92)';
    this.border = {
      lineWidth: 3,
      style: '#7dd3fc',
      corner: 'round',
      glow: true,
    };
    this.scrollBox = {
      width: 6,
      background: 'rgba(100, 150, 200, 0.3)',
      color: '#7dd3fc',
    };
    this.fontStyle = '#ffffff';
    this.lines = [];
    this.x = 0;
    this.y = 0;
    // Typewriter effect settings
    this.typewriterEnabled = true;
    this.typewriterSpeed = 30; // ms per character
    this.typewriterIndex = 0;
    this.typewriterStartTime = 0;
    this.typewriterComplete = false;
    this.totalChars = 0;
    // Speaker name
    this.speaker = null;
    this.speakerColor = '#7dd3fc';
    // Animation
    this.animationTime = 0;
  }

  /**
   * Initializes the textbox.
   * @param {string} text - The text to display.
   * @param {number} x - The x position.
   * @param {number} y - The y position.
   * @param {number} width - The width.
   * @param {number} height - The height.
   * @param {Object} [options={}] - Additional options.
   */
  init = (text, x, y, width, height, options = {}) => {
    this.text = text || '';
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.portrait = options.portrait ?? null;
    this.speaker = options.speaker ?? null;
    this.typewriterStartTime = Date.now();
    this.typewriterIndex = 0;
    this.typewriterComplete = false;
    this.totalChars = 0;
    this.lines = [];
    this.dirty = true; // Force re-fitting text
    this.setOptions(options);
    this.cleanit();
  };

  /**
   * Cleans and formats the text.
   * @param {boolean} [dontFitText=false] - Whether to skip fitting text.
   */
  cleanit = dontFitText => {
    if (this.dirty) {
      this.setFont();
      this.getTextPos();
      this.dirty = false;
      if (!dontFitText) {
        this.fitText();
      }
    }
  };

  /**
   * Applies options to the textbox.
   * @param {Object} options - The options to apply.
   */
  setOptions = options => {
    Object.keys(this).forEach(key => {
      if (options[key] !== undefined) {
        this[key] = options[key];
        this.dirty = true;
      }
    });
  };

  /**
   * Applies the font settings.
   */
  setFont = () => {
    this.fontStr = this.fontSize + 'px ' + this.font;
    this.textHeight = this.fontSize + Math.ceil(this.fontSize * 0.25);
  };

  /**
   * Gets the text position.
   */
  getTextPos = () => {
    if (this.align === 'left') {
      this.textPos = 8;
    } else if (this.align === 'right') {
      this.textPos = Math.floor(this.width - this.scrollBox.width - this.fontSize / 4);
    } else {
      this.textPos = Math.floor((this.width - -this.scrollBox.width) / 2);
    }
  };

  /**
   * Fits the text to the textbox.
   */
  fitText = () => {
    let { ctx } = this;
    this.cleanit(true); // MUST PASS TRUE or will recurse to call stack overflow
    ctx.font = this.fontStr;
    ctx.textAlign = this.align;
    ctx.textBaseline = 'top';
    let words = this.text.split(' ');
    this.lines.length = 0;
    let line = '';
    let space = '';
    const maxWidth = this.width - this.scrollBox.width - 16 - (this.portrait ? 84 : 0);
    while (words.length > 0) {
      let word = words.shift();
      let width = ctx.measureText(line + space + word).width;
      if (width < maxWidth) {
        line += space + word;
        space = ' ';
      } else {
        if (space === '') {
          // if one word too big put it in anyways
          line += word;
        } else {
          words.unshift(word);
        }
        this.lines.push(line);
        space = '';
        line = '';
      }
    }
    if (line !== '') {
      this.lines.push(line);
    }
    this.maxScroll = (this.lines.length + 0.5) * this.textHeight - this.height;
    // Calculate total character count for typewriter
    this.totalChars = this.lines.reduce((sum, line) => sum + line.length, 0);
  };

  /**
   * Draws the textbox border with optional glow effect.
   * @param {boolean} [portrait=false] - Whether to include portrait space.
   */
  drawBorder = (portrait = false) => {
    let { ctx } = this;
    let bw = this.border.lineWidth / 2;
    ctx.lineJoin = this.border.corner;
    ctx.lineWidth = this.border.lineWidth;

    const boxX = portrait ? this.x + 84 : this.x;
    const boxWidth = portrait ? this.width - 84 : this.width;

    // Animated glow effect
    if (this.border.glow) {
      const time = Date.now() * 0.003;
      ctx.shadowColor = this.border.style;
      ctx.shadowBlur = 10 + Math.sin(time * 2) * 3;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }

    ctx.strokeStyle = this.border.style;
    ctx.strokeRect(boxX - bw, this.y - bw, boxWidth + 2 * bw, this.height + 2 * bw);

    // Reset shadow
    ctx.shadowBlur = 0;
  };

  /**
   * Draws the scrollbar on the side.
   */
  drawScrollBox = () => {
    let { ctx } = this;
    let scale = this.height / (this.lines.length * this.textHeight);
    ctx.fillStyle = this.scrollBox.background;
    ctx.fillRect(
      this.x + this.width - this.scrollBox.width,
      this.y,
      this.scrollBox.width,
      this.height
    );
    ctx.fillStyle = this.scrollBox.color;
    let barsize = this.height * scale;
    if (barsize > this.height) {
      barsize = this.height;
    }
    // Rounded scrollbar
    const barY = this.y - this.scrollY * scale;
    const barX = this.x + this.width - this.scrollBox.width;
    ctx.beginPath();
    ctx.roundRect(barX, barY, this.scrollBox.width, barsize, 3);
    ctx.fill();
  };

  /**
   * Draws the portrait with a decorative frame.
   */
  drawPortrait = () => {
    let { ctx } = this;
    // Draw portrait frame
    ctx.strokeStyle = this.border.style;
    ctx.lineWidth = 2;
    ctx.strokeRect(this.x - 2, this.y + 36, 80, 80);
    // Draw portrait
    ctx.drawImage(this.portrait.image, this.x, this.y + 38, 76, 76);
  };

  /**
   * Draws the speaker name above the dialogue box.
   */
  drawSpeakerName = () => {
    if (!this.speaker) return;
    let { ctx } = this;
    ctx.save(); // Save context state

    const nameX = this.portrait ? this.x + 90 : this.x + 10;
    const nameY = this.y - 28;

    // Draw name background pill
    ctx.font = 'bold 18px ' + this.font;
    const nameWidth = ctx.measureText(this.speaker).width + 20;

    ctx.fillStyle = 'rgba(20, 30, 50, 0.95)';
    ctx.beginPath();
    ctx.roundRect(nameX - 10, nameY - 6, nameWidth, 26, 6);
    ctx.fill();

    ctx.strokeStyle = this.speakerColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw name text
    ctx.fillStyle = this.speakerColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(this.speaker, nameX, nameY);

    ctx.restore(); // Restore context state
  };

  /**
   * Scrolls to a position.
   * @param {number} pos - The scroll position.
   */
  scroll = pos => {
    this.cleanit();
    this.scrollY = -pos;
    if (this.scrollY > 0) {
      this.scrollY = 0;
    } else if (this.scrollY < -this.maxScroll) {
      this.scrollY = -this.maxScroll;
    }
  };

  /**
   * Scrolls by lines.
   * @param {number} x - The number of lines to scroll.
   */
  scrollLines = x => {
    this.cleanit();
    this.scrollY = -this.textHeight * x;
    if (this.scrollY > 0) {
      this.scrollY = 0;
    } else if (this.scrollY < -this.maxScroll) {
      this.scrollY = -this.maxScroll;
    }
  };

  /**
   * Skips the typewriter effect and shows all text immediately.
   */
  skipTypewriter = () => {
    this.typewriterComplete = true;
    this.typewriterIndex = this.totalChars || 0;
  };

  /**
   * Checks if typewriter animation is complete.
   * @returns {boolean} True if complete.
   */
  isTypewriterComplete = () => {
    return this.typewriterComplete || !this.typewriterEnabled;
  };

  /**
   * Renders the textbox with typewriter effect.
   */
  render = () => {
    let { ctx } = this;
    this.cleanit();
    ctx.font = this.fontStr;
    ctx.textAlign = this.align;
    ctx.textBaseline = 'top';

    // Draw speaker name if present
    if (this.speaker) {
      this.drawSpeakerName();
    }

    if (this.portrait) {
      this.drawBorder(true);
      this.drawPortrait();
      ctx.save(); // need this to reset the clip area
      ctx.fillStyle = this.background;
      ctx.fillRect(this.x + 84, this.y, this.width - 84, this.height);
    } else {
      this.drawBorder();
      ctx.save(); // need this to reset the clip area
      ctx.fillStyle = this.background;
      ctx.fillRect(this.x, this.y, this.width, this.height);
    }
    this.drawScrollBox();

    // Important text does not like being place at fractions of a pixel
    if (this.portrait) {
      ctx.beginPath();
      ctx.rect(this.x + 84, this.y, this.width - this.scrollBox.width - 84, this.height);
      ctx.clip();
      ctx.setTransform?.(1, 0, 0, 1, this.x + 84, Math.floor(this.y + this.scrollY));
    } else {
      ctx.beginPath();
      ctx.rect(this.x, this.y, this.width - this.scrollBox.width, this.height);
      ctx.clip();
      ctx.setTransform?.(1, 0, 0, 1, this.x, Math.floor(this.y + this.scrollY));
    }

    ctx.fillStyle = this.fontStyle;

    // Typewriter effect: calculate how many chars to show based on time
    if (this.typewriterEnabled && !this.typewriterComplete) {
      const elapsed = Date.now() - this.typewriterStartTime;
      const charsToShow = Math.floor(elapsed / this.typewriterSpeed);

      if (charsToShow >= this.totalChars) {
        this.typewriterComplete = true;
      }

      // Draw text with typewriter effect
      let charCount = 0;
      for (let i = 0; i < this.lines.length; i++) {
        const line = this.lines[i];
        const lineStart = charCount;
        const lineEnd = charCount + line.length;

        if (charsToShow <= lineStart) {
          // Haven't reached this line yet - don't draw
          break;
        } else if (charsToShow >= lineEnd) {
          // Show entire line
          ctx.fillText(line, this.textPos, Math.floor(i * this.textHeight) + 2);
        } else {
          // Partial line - typewriter effect
          const visibleChars = charsToShow - lineStart;
          const visibleText = line.substring(0, visibleChars);
          ctx.fillText(visibleText, this.textPos, Math.floor(i * this.textHeight) + 2);

          // Draw cursor
          const cursorX = this.textPos + ctx.measureText(visibleText).width;
          const cursorY = Math.floor(i * this.textHeight) + 2;
          ctx.fillStyle = this.speakerColor || '#7dd3fc';
          ctx.fillRect(cursorX + 2, cursorY, 2, this.fontSize);
          ctx.fillStyle = this.fontStyle;
        }
        charCount = lineEnd + 1; // +1 for space between lines
      }
    } else {
      // No typewriter - show all text immediately
      for (let i = 0; i < this.lines.length; i++) {
        ctx.fillText(this.lines[i], this.textPos, Math.floor(i * this.textHeight) + 2);
      }
    }

    ctx.restore(); // remove the clipping
  };
}
