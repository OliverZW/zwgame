import type { Dump } from "../nodes/types";
export interface MaterialDump {
  effect: string;
  technique: number;
  data: Array<{
    passes: Array<{
      props: Dump[];
      defines: Dump[];
    }>;
  }>;
}
