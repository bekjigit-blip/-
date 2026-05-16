
export type ContentType = 'Мәтін' | 'Цифрлық Өнер' | 'Музыка' | 'Код';

export type AuditMode = 'legal' | 'academic' | 'creative' | 'balanced';

export type GeminiModel = 'gemini-3-flash-preview' | 'gemini-3.1-pro-preview' | 'gemini-3.1-flash-lite-preview';

export interface ContentAudit {
  id: string;
  type: string;
  similarityScore: number; // 0 to 100
  originalSource: string;
  isInfringement: boolean;
  legalRisk: string;
  risk?: string; // Short risk level (Төмен, Орташа, Жоғары)
  ethicalNote?: string;
  transformationLevel: number; // How much it changed from source
  verdict?: string;
  citations?: string[];
  createdAt: any;
}

export interface CopyrightStats {
  scannedCount: number;
  infringementRate: number;
  averageSimilarity: number;
}

export interface EthicalDilemma {
  title: string;
  description: string;
  options: {
    label: string;
    impact: string;
    legalNote: string;
  }[];
}
