export interface AssetInfo {
  uuid: string;
  url: string;
  file?: string;
  type: string;
  extends?: string[];
  readonly?: boolean;
  isDirectory?: boolean;
  isSubAsset?: boolean;
}
