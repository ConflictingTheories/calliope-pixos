/**
 * PixoSpritz Editor UI Components
 *
 * Canonical primitives (Button, Input, Modal, Field, EmptyState, Badge,
 * Spinner, ProgressBar) are sourced from `@pixospritz/ui`.
 * Editor-specific layout and data widgets remain exported below for
 * backwards compatibility while callers consolidate on `@pixospritz/ui`.
 */

// Theme (canonical design tokens live in design-system.css)
import '../design-system/design-system.css';

// Canonical @pixospritz/ui primitives
export {
  Modal,
  Field,
  EmptyState,
  Spinner,
  ProgressBar,
  Toast,
  ToolInspectorLayout,
  Button as UIButton,
  Input as UIInput,
  Badge as UIBadge,
  Panel as UIPanel,
  Tabs as UITabs,
  Tooltip as UITooltip,
  IconButton as UIIconButton,
  Divider as UIDivider,
} from '@pixospritz/ui';

// Layout
export { Panel } from './layout/Panel';
export { Container } from './layout/Container';
export { Row, Col } from './layout/Grid';
export { Divider } from './layout/Divider';

// Buttons (legacy editor-styled wrappers)
export { Button } from './buttons/Button';
export { ButtonGroup } from './buttons/ButtonGroup';
export { ButtonToolbar } from './buttons/ButtonToolbar';
export { IconButton } from './buttons/IconButton';

// Form inputs
export { Input } from './inputs/Input';
export { InputNumber } from './inputs/InputNumber';
export { InputGroup } from './inputs/InputGroup';
export { Checkbox } from './inputs/Checkbox';
export { Radio, RadioGroup } from './inputs/Radio';
export { Toggle } from './inputs/Toggle';
export { SelectPicker } from './inputs/SelectPicker';
export { Slider } from './inputs/Slider';

// Overlays
export { Tooltip, Whisper } from './overlays/Tooltip';

// Display
export { Message } from './display/Message';
export { Tag } from './display/Tag';
export { Badge } from './display/Badge';
export { Progress } from './display/Progress';

// Navigation
export { Nav } from './navigation/Nav';
export { Tabs } from './navigation/Tabs';
export { Steps } from './navigation/Steps';

// Data Display
export { List } from './data/List';
export { Uploader } from './data/Uploader';
export { Loader } from './data/Loader';
export { Placeholder } from './data/Placeholder';
