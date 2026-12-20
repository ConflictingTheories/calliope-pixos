/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * AI Generator - Template Selector
 * UI component for browsing and selecting pre-built game templates.
 */

import { useState, useMemo } from 'react';
import {
  BookOpen,
  Building2,
  Castle,
  Clapperboard,
  Clock,
  Gamepad2,
  Ghost,
  Mic,
  Package,
  Rocket,
  Search,
  Smile,
  Sprout,
  Star,
} from 'lucide-react';
import { Panel, Button, ButtonGroup, Tag, Input, InputGroup } from '@pixospritz/ui';

import {
  GAME_TEMPLATES,
  TEMPLATE_CATEGORIES,
  COMPLEXITY,
  getStarterTemplates,
  getFeaturedTemplates,
} from './services/gameTemplates.js';

import './styles/template-selector.css';

/**
 * Complexity badge colors
 */
const COMPLEXITY_COLORS = {
  [COMPLEXITY.STARTER]: 'green',
  [COMPLEXITY.STANDARD]: 'blue',
  [COMPLEXITY.ADVANCED]: 'violet',
};

/**
 * Complexity labels
 */
const COMPLEXITY_LABELS = {
  [COMPLEXITY.STARTER]: { label: 'Starter', Icon: Sprout },
  [COMPLEXITY.STANDARD]: { label: 'Standard', Icon: Star },
  [COMPLEXITY.ADVANCED]: { label: 'Advanced', Icon: Rocket },
};

/**
 * Category icons
 */
const CATEGORY_ICONS = {
  [TEMPLATE_CATEGORIES.FANTASY]: Castle,
  [TEMPLATE_CATEGORIES.SCIFI]: Rocket,
  [TEMPLATE_CATEGORIES.MODERN]: Building2,
  [TEMPLATE_CATEGORIES.HORROR]: Ghost,
  [TEMPLATE_CATEGORIES.COMEDY]: Smile,
  [TEMPLATE_CATEGORIES.EDUCATIONAL]: BookOpen,
};

/**
 * Creative format filter options
 */
const FORMAT_FILTER_OPTIONS = [
  { id: 'all', label: 'All Formats', Icon: null },
  { id: 'game', label: 'Game', Icon: Gamepad2 },
  { id: 'visual-novel', label: 'Visual Novel', Icon: BookOpen },
  { id: 'cinema', label: 'Movie', Icon: Clapperboard },
  { id: 'podcast', label: 'Podcast', Icon: Mic },
];

/**
 * Template Card Component
 * @param {{ template: any, onSelect: Function, isSelected: boolean }} props - Component props.
 * @returns {JSX.Element}
 */
function TemplateCard({ template, onSelect, isSelected }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      className={`template-card ${isSelected ? 'template-card-selected' : ''}`}
      onClick={() => onSelect(template)}
    >
      <div className="template-card-header">
        <span className="template-card-name">{template.name}</span>
        {template.featured && (
          <Tag color="orange" size="sm">
            Featured
          </Tag>
        )}
      </div>

      <p className="template-card-description">{template.description}</p>

      <div className="template-card-meta">
        {(() => {
          const comp = COMPLEXITY_LABELS[template.complexity];
          const CompIcon = comp?.Icon;
          const CatIcon = CATEGORY_ICONS[template.category];
          return (
            <>
              <Tag color={COMPLEXITY_COLORS[template.complexity]} size="sm">
                {CompIcon && <CompIcon size={11} aria-hidden="true" />}{' '}
                {comp?.label || template.complexity}
              </Tag>
              <span className="template-meta-item">
                {CatIcon && <CatIcon size={12} aria-hidden="true" />} {template.category}
              </span>
            </>
          );
        })()}
        <span className="template-meta-item">
          <Clock size={12} aria-hidden="true" /> {template.estimatedTime}
        </span>
        <span className="template-meta-item">
          <Package size={12} aria-hidden="true" /> ~{template.estimatedAssets} assets
        </span>
      </div>

      <div className="template-card-tags">
        {template.tags.slice(0, 4).map((tag, i) => (
          <Tag key={i} size="sm">
            {tag}
          </Tag>
        ))}
      </div>
    </div>
  );
}

/**
 * Template Selector Component
 * @param {{ onSelectTemplate: Function, selectedTemplate: any }} props - Component props.
 * @returns {JSX.Element}
 */
function TemplateSelector({ onSelectTemplate, selectedTemplate }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [formatFilter, setFormatFilter] = useState('all');

  // Filter templates based on format mode, category/collection filter, and search
  const filteredTemplates = useMemo(() => {
    let templates = GAME_TEMPLATES;

    // Apply filter
    if (activeFilter === 'featured') {
      templates = getFeaturedTemplates();
    } else if (activeFilter === 'starter') {
      templates = getStarterTemplates();
    } else if (Object.values(TEMPLATE_CATEGORIES).includes(activeFilter)) {
      templates = templates.filter(t => t.category === activeFilter);
    } else if (Object.values(COMPLEXITY).includes(activeFilter)) {
      templates = templates.filter(t => t.complexity === activeFilter);
    }

    // Apply format mode filter
    if (formatFilter !== 'all') {
      templates = templates.filter(t => (t.formatMode || 'game') === formatFilter);
    }

    // Apply search
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      templates = templates.filter(
        t =>
          t.name.toLowerCase().includes(query) ||
          t.description.toLowerCase().includes(query) ||
          t.tags.some(tag => tag.toLowerCase().includes(query))
      );
    }

    return templates;
  }, [searchQuery, activeFilter, formatFilter]);

  return (
    <div className="template-selector">
      <div className="template-selector-header">
        <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <Gamepad2 size={18} aria-hidden="true" /> Game Templates
        </h3>
        <p>Choose a template to generate a complete game package</p>
      </div>

      {/* Search */}
      <div className="template-search">
        <InputGroup inside>
          <Input
            placeholder="Search templates..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
          <InputGroup.Addon>
            <Search size={13} aria-hidden="true" />
          </InputGroup.Addon>
        </InputGroup>
      </div>

      {/* Format Mode Filters */}
      <div className="template-filters" data-testid="template-format-filters">
        <ButtonGroup size="xs">
          {FORMAT_FILTER_OPTIONS.map(({ id, label, Icon }) => (
            <Button
              key={id}
              appearance={formatFilter === id ? 'primary' : 'ghost'}
              onClick={() => setFormatFilter(id)}
            >
              {Icon && <Icon size={12} aria-hidden="true" />} {label}
            </Button>
          ))}
        </ButtonGroup>
      </div>

      {/* Category Filters */}
      <div className="template-filters">
        <ButtonGroup size="xs">
          <Button
            appearance={activeFilter === 'all' ? 'primary' : 'ghost'}
            onClick={() => setActiveFilter('all')}
          >
            All
          </Button>
          <Button
            appearance={activeFilter === 'featured' ? 'primary' : 'ghost'}
            onClick={() => setActiveFilter('featured')}
          >
            <Star size={12} aria-hidden="true" /> Featured
          </Button>
          <Button
            appearance={activeFilter === 'starter' ? 'primary' : 'ghost'}
            onClick={() => setActiveFilter('starter')}
          >
            <Sprout size={12} aria-hidden="true" /> Starters
          </Button>
        </ButtonGroup>

        <ButtonGroup size="xs" style={{ marginLeft: '1rem' }}>
          <Button
            appearance={activeFilter === TEMPLATE_CATEGORIES.FANTASY ? 'primary' : 'ghost'}
            onClick={() => setActiveFilter(TEMPLATE_CATEGORIES.FANTASY)}
          >
            <Castle size={12} aria-hidden="true" /> Fantasy
          </Button>
          <Button
            appearance={activeFilter === TEMPLATE_CATEGORIES.SCIFI ? 'primary' : 'ghost'}
            onClick={() => setActiveFilter(TEMPLATE_CATEGORIES.SCIFI)}
          >
            <Rocket size={12} aria-hidden="true" /> Sci-Fi
          </Button>
          <Button
            appearance={activeFilter === TEMPLATE_CATEGORIES.HORROR ? 'primary' : 'ghost'}
            onClick={() => setActiveFilter(TEMPLATE_CATEGORIES.HORROR)}
          >
            <Ghost size={12} aria-hidden="true" /> Horror
          </Button>
          <Button
            appearance={activeFilter === TEMPLATE_CATEGORIES.EDUCATIONAL ? 'primary' : 'ghost'}
            onClick={() => setActiveFilter(TEMPLATE_CATEGORIES.EDUCATIONAL)}
          >
            <BookOpen size={12} aria-hidden="true" /> Educational
          </Button>
          <Button
            appearance={activeFilter === TEMPLATE_CATEGORIES.MODERN ? 'primary' : 'ghost'}
            onClick={() => setActiveFilter(TEMPLATE_CATEGORIES.MODERN)}
          >
            <Building2 size={12} aria-hidden="true" /> Modern
          </Button>
        </ButtonGroup>
      </div>

      {/* Template Grid */}
      <div className="template-grid">
        {filteredTemplates.length === 0 ? (
          <div className="template-empty">
            <p>No templates match your search.</p>
            <Button
              appearance="ghost"
              onClick={() => {
                setSearchQuery('');
                setActiveFilter('all');
                setFormatFilter('all');
              }}
            >
              Clear filters
            </Button>
          </div>
        ) : (
          filteredTemplates.map(template => (
            <TemplateCard
              key={template.id}
              template={template}
              onSelect={onSelectTemplate}
              isSelected={selectedTemplate?.id === template.id}
            />
          ))
        )}
      </div>

      {/* Selected Template Preview */}
      {selectedTemplate && (
        <Panel bordered className="template-preview">
          <h4>{selectedTemplate.name}</h4>
          <p>{selectedTemplate.description}</p>

          <div className="template-preview-prompt">
            <strong>Generation Prompt:</strong>
            <pre>{selectedTemplate.prompt}</pre>
          </div>

          <div className="template-preview-assets">
            <strong>Expected Assets ({selectedTemplate.expectedAssets.length}):</strong>
            <ul>
              {selectedTemplate.expectedAssets.slice(0, 10).map((asset, i) => (
                <li key={i}>{asset}</li>
              ))}
              {selectedTemplate.expectedAssets.length > 10 && (
                <li>...and {selectedTemplate.expectedAssets.length - 10} more</li>
              )}
            </ul>
          </div>
        </Panel>
      )}
    </div>
  );
}

export default TemplateSelector;
