import type { ImportKind } from "@/apis/adminApi";

export interface KindInfo {
  value: ImportKind;
  label: string;
  /** Whether a .zip of documents can be imported at once. */
  archive?: boolean;
  /** Rules chapters are .docx only; the rest also take .txt and .pdf. */
  docxOnly?: boolean;
}

export const KINDS: KindInfo[] = [
  { value: "traits", label: "Traits" },
  { value: "powers", label: "Powers" },
  { value: "jobs", label: "Jobs" },
  { value: "races", label: "Races" },
  { value: "items", label: "Items" },
  { value: "creatures", label: "Creatures", archive: true },
  { value: "rules", label: "Rules", archive: true, docxOnly: true },
];

/** The importers that send the document to the AI (each run costs AI usage). */
export const USES_AI: ImportKind[] = ["traits", "powers", "jobs", "races"];

export const kindLabel = (kind: ImportKind) => KINDS.find((k) => k.value === kind)?.label ?? kind;

/** Result lists that only hold ids (not worth listing). */
export const ID_LISTS = new Set(["inserted_ids", "inserted_trait_ids"]);

/** Whether a result list holds problems (shown in red). */
export const isProblemList = (key: string) => key.startsWith("invalid") || key === "errors";

/** "valid_traits" -> "valid traits". */
export const listLabel = (key: string) => key.replaceAll("_", " ");
