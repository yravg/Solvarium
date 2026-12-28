import type { ReactElement, ReactNode, Ref } from 'react';

export interface SelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  options?: Array<SelectOption | string | number>;
  quiet?: boolean;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLSelectElement>;
  [prop: string]: unknown;
}

export interface InputProps {
  invalid?: boolean;
  className?: string;
  type?: string;
  ref?: Ref<HTMLInputElement>;
  [prop: string]: unknown;
}

export function Select(props: SelectProps): ReactElement | null;
export function Input(props: InputProps): ReactElement | null;
export function Field(props: Record<string, unknown>): ReactElement | null;
export function Segmented(props: Record<string, unknown>): ReactElement | null;
export function Tabs(props: Record<string, unknown>): ReactElement | null;
export function FilterChips(props: Record<string, unknown>): ReactElement | null;
export function Table(props: Record<string, unknown>): ReactElement | null;
export function Th(props: Record<string, unknown>): ReactElement | null;
export function ExpandRow(props: Record<string, unknown>): ReactElement | null;
export function KpiTile(props: Record<string, unknown>): ReactElement | null;
export function KpiBand(props: Record<string, unknown>): ReactElement | null;
export function StatusPill(props: Record<string, unknown>): ReactElement | null;
export function Meter(props: Record<string, unknown>): ReactElement | null;
export function Section(props: Record<string, unknown>): ReactElement | null;
export function Fold(props: Record<string, unknown>): ReactElement | null;
export function EmptyState(props: Record<string, unknown>): ReactElement | null;
export function SourceNote(props: Record<string, unknown>): ReactElement | null;
export function Skeleton(props: Record<string, unknown>): ReactElement | null;
export function SideNav(props: Record<string, unknown>): ReactElement | null;
export function Stepper(props: Record<string, unknown>): ReactElement | null;
export function nextItem(items: unknown[], current: unknown, delta: number): unknown;
