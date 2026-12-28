export type DriveItemSource = 'builtin' | 'skill' | 'org' | 'blueprint';

export type DriveItemKind = 'Check' | 'Workflow' | 'Skill' | 'Blueprint';

export type TemplateParamType = 'text' | 'number' | 'date' | 'select';

export interface TemplateParamDef {
  name: string;
  label: string;
  type: TemplateParamType;
  defaultValue?: string;
  placeholder?: string;
  options?: string[];
  required?: boolean;
}

export interface DriveItem {
  id: string;
  name: string;
  description: string;
  kind: DriveItemKind;
  source: DriveItemSource;
  sourceLabel: string;
  command?: string;
  useWhen?: string;
  template: string;
  params: TemplateParamDef[];
  blueprintId?: string;
  playbookId?: string;
  updatedAt?: string;
  updatedBy?: string;
  readonly?: boolean;
}

export interface OrgSharedPlaybook {
  id: string;
  name: string;
  description: string;
  kind: 'Check' | 'Workflow';
  useWhen: string;
  template: string;
  params: TemplateParamDef[];
  updatedAt: string;
  updatedBy?: string;
}

export interface WorkspaceMacro {
  key: string;
  value: string;
  description?: string;
  updatedAt?: string;
}

export interface DriveStoreSnapshot {
  orgPlaybooks: OrgSharedPlaybook[];
  macros: WorkspaceMacro[];
  sync: 'local' | 'synced' | 'saving' | 'offline';
}

export interface DriveRunPayload {
  item: DriveItem;
  renderedPrompt: string;
  values: Record<string, string>;
}
