export type FeatureCategory =
  | 'plan'
  | 'resources'
  | 'cost'
  | 'risk'
  | 'control'
  | 'compare'
  | 'exchange'
  | 'automation'
  | 'workspace'
  | 'help';

export type FeatureRole = 'viewer' | 'planner' | 'admin';
export type FeatureState = 'available' | 'new' | 'gated';

export interface FeatureSize {
  readonly w: number;
  readonly h: number;
}

export interface FeatureGate {
  readonly reason: string;
}

export interface FeatureDescriptorInput {
  readonly id: string;
  readonly name: string;
  readonly category: FeatureCategory;
  readonly keywords?: readonly string[];
  readonly stories?: readonly string[];
  readonly state?: FeatureState;
  readonly gate?: FeatureGate;
  readonly minRole?: FeatureRole;
  readonly hotkey?: string | null;
  readonly singleton?: boolean;
  readonly size?: FeatureSize;
  readonly dock?: string | null;
  readonly icon?: string | null;
  readonly needs?: readonly string[] | boolean;
  readonly load?: () => Promise<unknown>;
  readonly open?: (...args: unknown[]) => unknown;
  readonly [key: string]: unknown;
}

export type FeatureDescriptor = Readonly<FeatureDescriptorInput>;
