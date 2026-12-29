// Utilities
export { cn } from './lib/utils';

// shadcn/ui Radix primitives
export { Button, buttonVariants, type ButtonProps } from './primitives/button';
export { Input, Textarea, Label, type InputProps, type TextareaProps } from './primitives/input';
export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter
} from './primitives/card';
export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator
} from './primitives/select';
export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  SheetContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  type SheetContentProps
} from './primitives/dialog';
export {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel
} from './primitives/alert-dialog';
export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuGroup,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from './primitives/dropdown-menu';
export { Popover, PopoverTrigger, PopoverAnchor, PopoverContent } from './primitives/popover';
export { Tabs, TabsList, TabsTrigger, TabsContent } from './primitives/tabs';
export {
  Switch,
  Checkbox,
  Separator,
  Avatar,
  AvatarFallback,
  Skeleton,
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent
} from './primitives/controls';
export {
  SearchableSelect,
  type SearchableOption,
  type SearchableSelectProps
} from './primitives/searchable-select';

// Tchoply domain components
export {
  AppShell,
  type AppShellProps,
  type NavItem,
  type NavGroup,
  type BreadcrumbItem,
  type ShellNotification
} from './components/AppShell';
export { ConfirmDialog, type ConfirmDialogProps } from './components/ConfirmDialog';
export { DataTable, type DataTableColumn, type DataTableProps } from './components/DataTable';
export { EmptyState, type EmptyStateProps } from './components/EmptyState';
export { FilterBar, type FilterBarProps } from './components/FilterBar';
export { InlineAlert, type InlineAlertProps } from './components/InlineAlert';
export { MoneyValue, formatMoneyValue, type MoneyValueProps } from './components/MoneyValue';
export { PageHeader, type PageHeaderProps } from './components/PageHeader';
export { PermissionGate, type PermissionGateProps } from './components/PermissionGate';
export { ReasonField, type ReasonFieldProps } from './components/ReasonField';
export { StatCard, type StatCardProps } from './components/StatCard';
export { StatusBadge, type StatusBadgeProps, type StatusTone } from './components/StatusBadge';
export { SurfaceCard, type SurfaceCardProps } from './components/SurfaceCard';
