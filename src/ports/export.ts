import type { ExportArtifact, ExportRequest } from "../core/export";

export interface Exporter {
  export(request: ExportRequest): Promise<ExportArtifact>;
}
