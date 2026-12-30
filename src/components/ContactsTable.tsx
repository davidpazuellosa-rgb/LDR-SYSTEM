"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiPath } from "@/lib/path";
import { ufSigla, UFS_BRASIL, estadoDaCelula, ufSiglaEstrita } from "@/lib/uf";
import { CONTACT_FIELDS } from "@/lib/contact-fields";
import { completeOrder, orderColumns } from "@/lib/base-columns";
import { STATUS_INCORRETO } from "@/lib/status";
import { valorDeValidacao } from "@/lib/validacao";
import { matrizParaTSV, tsvParaMatriz } from "@/lib/tsv";
import { salvarLote, chaveLote, MINIMO_LOTE } from "@/lib/salvar-lote";
import { chavesExigidas, estadoDaLinha, corDaCelula, proximaCelulaQueFalta, COR_TRACO, COR_GRAFIA, COR_NAO_POSSUI } from "@/lib/linha-cores";
import { soTracos, suspeitasEscrita, classeEspecial, ROTULO_MOTIVO, NAO_POSSUI, type MotivoEscrita } from "@/lib/valor-conta";
import { isCompleteVisivel, customsCompletos, isRowVazia, type ReqRow } from "@/lib/completude";
import { useToast } from "@/components/Toast";
import { useDialog } from "@/components/Dialog";
import { useTitle } from "@/components/TitleContext";
import HistoricoModal from "@/components/HistoricoModal";
import ColumnFilterPopover from "@/components/ColumnFilterPopover";
import ListaEditor from "@/components/ListaEditor";
import { PAGINA_COL, PREFIXO_PAGINA } from "@/lib/base-abas";
import { corDaOpcao, valorValidoNaLista, CORES_LISTA } from "@/lib/coluna-lista";
import type { CustomCol } from "@/lib/base-columns";
import { useRealtimeSheet, type EditItem, type ReorderPayload, type RowsPayload, type LayoutPayload } from "@/lib/useRealtimeSheet";

type Contact = {
  id: string;
  status: string;
  [key: string]: string | null | undefined;
};

type CellRef = {
  row: number;
  col: number;
};

type CellFmt = {
  b?: boolean;
  i?: boolean;
  s?: boolean;
  color?: string;
  bg?: string;
  align?: "left" | "center" | "right";
};

// Uma alteração de valor de célula; o histórico guarda LOTES (um lote por ação),
// para que desfazer/refazer revertam edição única, colar, limpar, recortar e mesclar.
type CellEdit = { id: string; key: string; prev: string; next: string };
type FormatEdit = { id: string; key: string; prev: CellFmt; next: CellFmt };
type HistoryAction =
  | { kind: "cells"; edits: CellEdit[] }
  | { kind: "formats"; edits: FormatEdit[] }
  // Exclusão de linhas (soft delete): guarda os contatos, seus formatos e a posição
  // original de cada um (índice no array `contacts`) para restaurar (desfazer) no lugar
  // certo, ou excluir de novo (refazer).
  | { kind: "delete"; contacts: Contact[]; formats: Record<string, Record<string, CellFmt>>; positions: number[] }
  // Inserção de linhas: é o inverso de "delete". Desfazer = excluir as linhas criadas;
  // refazer = restaurá-las na mesma posição. Reaproveita applyDeleteBatch.
  | { kind: "insert"; contacts: Contact[]; formats: Record<string, Record<string, CellFmt>>; positions: number[] }
  // Mesclar/desmesclar: guarda o conjunto de mesclas antes/depois e as edições de
  // valor feitas (limpar as células não-âncora), tudo num passo só de desfazer.
  | { kind: "merge"; prevMerges: MergeRegion[]; nextMerges: MergeRegion[]; edits: CellEdit[] }
  // Excluir coluna (soft, admin): limpa o conteúdo + oculta a(s) coluna(s) num passo só.
  // Desfazer restaura os valores e mostra as colunas de novo.
  | { kind: "coldelete"; edits: CellEdit[]; colKeys: string[] }
  // Classificar A→Z/Z→A (compartilhado): guarda a ordem de ids antes/depois e qual
  // coluna/direção estava ativa antes (null = nunca tinha sido ordenado).
  | {
      kind: "sort";
      prevIds: string[];
      nextIds: string[];
      prevSort: { key: string; dir: "asc" | "desc" } | null;
      nextSort: { key: string; dir: "asc" | "desc" };
    };

// "Marca-d'água" de copiar/recortar (estilo Google Sheets): as células ficam
// tracejadas. No recorte, a origem só é apagada DEPOIS de colar (mover).
type Clip = {
  mode: "copy" | "cut";
  rect: { startRow: number; endRow: number; startCol: number; endCol: number };
  cells: { id: string; key: string }[];
};

// Mescla visual (estilo Excel/Sheets): um bloco de células vira uma só, exibindo o
// valor da âncora (canto superior esquerdo). Guardamos por IDENTIDADE (ids de linha +
// chaves de coluna), não por índice, para sobreviver a recarregar a página. A mescla
// só é DESENHADA quando as células estão contíguas na visão atual (aba/busca); se um
// filtro as separar, ela some visualmente sem perder os dados.
type MergeRegion = { anchorId: string; anchorKey: string; rowIds: string[]; colKeys: string[] };
const cellKey = (id: string, key: string) => `${id}::${key}`;
const regionCells = (m: MergeRegion) => m.rowIds.flatMap((id) => m.colKeys.map((k) => cellKey(id, k)));

// Dica visual ao passar o mouse (renderizada via portal para não ser cortada
// pelo overflow da barra de ferramentas). Mostra rápido, ~120ms.
function Tooltip({ label, children }: { label: string; children: React.ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.bottom + 6;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setPos({ x, y }), 120);
  };
  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    setPos(null);
  };

  return (
    <span className="inline-flex shrink-0" onMouseEnter={show} onMouseLeave={hide} onMouseDown={hide}>
      {children}
      {pos &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            role="tooltip"
            style={{ left: pos.x, top: pos.y }}
            className="pointer-events-none fixed z-[200] -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-800 px-2 py-1 text-xs font-medium text-white shadow-lg"
          >
            {label}
          </span>,
          document.body
        )}
    </span>
  );
}

function ToolBtn({
  title,
  onClick,
  disabled,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip label={title}>
      <button
        type="button"
        aria-label={title}
        onClick={onClick}
        disabled={disabled}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent"
      >
        {children}
      </button>
    </Tooltip>
  );
}

function ToolDivider() {
  return <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" />;
}

// Item do menu de contexto (botão direito).
function MenuRow({
  icon,
  label,
  shortcut,
  arrow,
  disabled,
  onClick,
}: {
  icon?: React.ReactNode;
  label: string;
  shortcut?: string;
  arrow?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex w-full items-center gap-3 px-3 py-1.5 text-left text-sm text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <span className="grid h-4 w-4 shrink-0 place-items-center text-slate-500">{icon}</span>
      <span className="flex-1 whitespace-nowrap">{label}</span>
      {shortcut && <span className="text-xs text-slate-400">{shortcut}</span>}
      {arrow && (
        <svg className="h-3.5 w-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}

// Converte um índice de coluna (0-based) na letra estilo planilha: 0 -> A, 25 -> Z, 26 -> AA.
function colLetter(index: number): string {
  let n = index + 1;
  let label = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

export default function ContactsTable({
  baseId,
  initialContacts,
  initialFormats = {},
  initialHeaders = {},
  initialMerges = [],
  initialCols = [],
  initialCustomValues = {},
  initialSort = null,
  initialOrder = [],
  initialHidden = [],
  initialDeleted = [],
  initialAbas = [],
  initialValidar = false,
  initialPaginas = [],
  regiao = null,
  initialSavedAt = null,
  me = { id: "", nome: "" },
  canDelete = true,
  canImport = true,
  canExport = true,
  canEditHeaders = false,
  backHref,
}: {
  baseId: string;
  initialContacts: Contact[];
  me?: { id: string; nome: string };
  initialFormats?: Record<string, Record<string, CellFmt>>;
  initialHeaders?: Record<string, string>;
  initialMerges?: MergeRegion[];
  initialCols?: CustomCol[];
  initialCustomValues?: Record<string, Record<string, string>>;
  initialSort?: { key: string; dir: "asc" | "desc" } | null;
  initialOrder?: string[];
  initialHidden?: string[];
  initialDeleted?: string[];
  initialAbas?: string[];
  initialValidar?: boolean;
  initialPaginas?: string[];
  regiao?: string | null;
  initialSavedAt?: string | null;
  canDelete?: boolean;
  canImport?: boolean;
  canExport?: boolean;
  canEditHeaders?: boolean;
  // Destino da seta "voltar" (fica na barra de funcionalidades, na mesma linha dos contadores).
  backHref?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  // Estado de salvamento mostrado ao lado do título (substitui os toasts da planilha).
  const { setSaved } = useTitle();
  const markSaving = useCallback(() => setSaved({ state: "saving", at: Date.now() }), [setSaved]);
  const markSaved = useCallback(() => setSaved({ state: "saved", at: Date.now() }), [setSaved]);
  const markSaveError = useCallback(() => setSaved({ state: "error", at: Date.now() }), [setSaved]);
  // Os contadores (concluídos / a preencher / validados) e as cores são calculados AQUI, na tela,
  // a cada edição. Antes, cada edição agendava um router.refresh() que recarregava a página
  // inteira (~10 MB e 4 s numa planilha grande) e SOBRESCREVIA os dados locais — quem seguia
  // digitando via os valores voltarem ao antigo ("células que atualizam sozinhas").
  // Só importação/desfazer/sincronização ainda recarregam, de propósito.
  // Mostra a última data salva ao abrir (persistida no updatedAt dos contatos);
  // limpa o indicador ao sair da planilha (outras telas não mostram nada).
  useEffect(() => {
    if (initialSavedAt) setSaved({ state: "saved", at: new Date(initialSavedAt).getTime() });
    return () => setSaved(null);
  }, [initialSavedAt, setSaved]);
  const [contacts, setContacts] = useState<Contact[]>(initialContacts);
  // Ao concluir importação/sincronização, o router.refresh() traz novos initialContacts;
  // sincroniza a grade pra os dados aparecerem sem recarregar a página inteira.
  useEffect(() => {
    setContacts(initialContacts);
  }, [initialContacts]);
  const [headerLabels, setHeaderLabels] = useState<Record<string, string>>(initialHeaders);
  const [importing, setImporting] = useState(false);
  const [historicoOpen, setHistoricoOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  // "Substituir": trocar também os rótulos das colunas pela nova planilha? (default sim)
  const [replaceColumns, setReplaceColumns] = useState(true);
  const [undoInfo, setUndoInfo] = useState<{ eventoId: string; resumo: string } | null>(null);
  // Tooltip instantâneo (o title nativo demora ~1s pra aparecer).
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const showTip = (e: React.MouseEvent, text: string) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ text, x: r.left + r.width / 2, y: r.bottom + 6 });
  };
  const [anchorCell, setAnchorCell] = useState<CellRef | null>(null);
  const [focusCell, setFocusCell] = useState<CellRef | null>(null);
  // Título da coluna: clique só SELECIONA (igual ao Google Sheets); só entra em
  // modo de digitar com duplo-clique — não é mais um <input> sempre aberto.
  const [editingHeaderKey, setEditingHeaderKey] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [search, setSearch] = useState("");
  // Filtro de escrita (pessoal, só nesta tela): hífen, escrita suspeita ou um tipo específico.
  const [filtroEscrita, setFiltroEscrita] = useState<"todas" | "traco" | "grafia" | MotivoEscrita>("todas");
  const [escritaOpen, setEscritaOpen] = useState(false);
  const [escritaPos, setEscritaPos] = useState({ x: 0, y: 0 });
  const [history, setHistory] = useState<HistoryAction[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryAction[]>([]);
  const [density, setDensity] = useState<"compacta" | "normal" | "ampla">("compacta");
  const [frozen] = useState(false);
  const [formats, setFormats] = useState<Record<string, Record<string, CellFmt>>>(initialFormats);
  // Célula em edição (null = apenas seleção, sem editar) e o caractere inicial ao digitar direto.
  const [editingCell, setEditingCell] = useState<CellRef | null>(null);
  const [editSeed, setEditSeed] = useState<string | null>(null);
  // Caixa de colar: aparece quando o navegador não deixa o menu ler a área de transferência.
  const [caixaColar, setCaixaColar] = useState<{ row: number; col: number; transpose: boolean; rect: { startRow: number; endRow: number; startCol: number; endCol: number } | null } | null>(null);
  // Menu de contexto (botão direito) e o submenu "Colar especial".
const [menu, setMenu] = useState<
  | { type: "cell"; x: number; y: number }
  | { type: "column"; x: number; y: number; col: number }
  | { type: "row"; x: number; y: number; row: number }
  | { type: "customcolumn"; x: number; y: number; colKey: string }
  | null
>(null);
const [pasteSpecialOpen, setPasteSpecialOpen] = useState(false);
const [visaoOpen, setVisaoOpen] = useState(false);
const [visaoPos, setVisaoPos] = useState({ x: 0, y: 0 });
const [alignOpen, setAlignOpen] = useState(false);
const [alignPos, setAlignPos] = useState({ x: 0, y: 0 });
const [searchOpen, setSearchOpen] = useState(false);
const [searchPos, setSearchPos] = useState({ x: 0, y: 0 });
const [hiddenRowIds, setHiddenRowIds] = useState<Set<string>>(() => new Set());
// Colunas ocultas/"excluídas" da visão (campos fixos não são apagados do banco).
// COMPARTILHADAS com o time (Base.headers.__hidden__), igual às mesclas e à
// ordenação — é o que garante que o CSV saia igual ao que está na tela.
const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(() => new Set(initialHidden));
// Colunas EXCLUÍDAS de verdade (também constam em hiddenColumns): não voltam por
// "Mostrar ocultas". Só o Ctrl+Z da própria exclusão as traz de volta.
const [deletedColumns, setDeletedColumns] = useState<Set<string>>(() => new Set(initialDeleted));
  // Células copiadas/recortadas e marcadas (tracejado tipo Google Sheets).
  const [clip, setClip] = useState<Clip | null>(null);
  // Mesclas visuais da base — compartilhadas por todo o time (salvas no banco,
  // dentro de headers.__merges__ via /api/bases/[id]/merges).
  const [merges, setMerges] = useState<MergeRegion[]>(initialMerges);
  const saveMerges = useCallback(
    (next: MergeRegion[]) => {
      setMerges(next);
      broadcastLayoutRef.current({ merges: next });
      markSaving();
      fetch(apiPath(`/api/bases/${baseId}/merges`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merges: next }),
      })
        .then((r) => (r.ok ? markSaved() : markSaveError()))
        .catch(() => markSaveError());
    },
    [baseId, markSaving, markSaved, markSaveError],
  );

  // ---- Layout das colunas (ordem + ocultas), compartilhado ----
  // Salvo em Base.headers.__order__/__hidden__ via /api/bases/[id]/layout.
  const persistLayout = useCallback(
    (payload: { order?: string[]; hidden?: string[]; deleted?: string[] }) => {
      broadcastLayoutRef.current(payload);
      markSaving();
      fetch(apiPath(`/api/bases/${baseId}/layout`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then((r) => (r.ok ? markSaved() : markSaveError()))
        .catch(() => markSaveError());
    },
    [baseId, markSaving, markSaved, markSaveError],
  );
  const changeDeleted = useCallback(
    (next: Set<string>) => {
      setDeletedColumns(next);
      persistLayout({ deleted: [...next] });
    },
    [persistLayout],
  );
  const changeHidden = useCallback(
    (next: Set<string>) => {
      setHiddenColumns(next);
      persistLayout({ hidden: [...next] });
    },
    [persistLayout],
  );

  // ---- Colunas personalizadas (bloco à direita) ----
  const [customCols, setCustomCols] = useState<CustomCol[]>(initialCols);
  const [customValues, setCustomValues] = useState<Record<string, Record<string, string>>>(initialCustomValues);
  const customValuesRef = useRef(customValues);
  customValuesRef.current = customValues;
  // Linha NOVA de verdade (inserida à mão aqui ou por um colega): colunas de lista com valor
  // padrão já mostram o padrão. Só preenche o que ainda não tem valor (não pisa em linha
  // restaurada por desfazer). O servidor grava o mesmo padrão em POST /api/contacts.
  const aplicarPadroesRef = useRef<(novas: Contact[]) => void>(() => {});
  function aplicarPadroes(novas: Contact[]) {
    const padroes = customCols.filter((c) => c.tipo === "lista" && c.padrao);
    if (padroes.length === 0 || novas.length === 0) return;
    setCustomValues((prev) => {
      const next = { ...prev };
      for (const ct of novas) {
        for (const col of padroes) {
          if (next[ct.id]?.[col.key] === undefined) next[ct.id] = { ...(next[ct.id] || {}), [col.key]: col.padrao as string };
        }
      }
      return next;
    });
  }
  aplicarPadroesRef.current = aplicarPadroes;
  const customValOf = useCallback(
    (contactId: string, key: string) => customValues[contactId]?.[key] ?? "",
    [customValues]
  );

  // ---- Ordenação compartilhada + filtro pessoal por coluna (estilo Excel/Sheets) ----
  // Ordenar é COMPARTILHADO (persistido em Contact.ordem + Base.headers.__sortBy__,
  // visível para todo mundo). Filtrar por valores é PESSOAL (só neste navegador, via
  // localStorage) — não afeta quem mais está editando ao mesmo tempo.
  const [sortInfo, setSortInfo] = useState<{ key: string; dir: "asc" | "desc" } | null>(initialSort);
  const [colFilters, setColFiltersState] = useState<Record<string, string[]>>({});
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`colfilter:${baseId}`);
      setColFiltersState(saved ? JSON.parse(saved) : {});
    } catch {
      setColFiltersState({});
    }
  }, [baseId]);
  const setColFilters = useCallback(
    (next: Record<string, string[]>) => {
      setColFiltersState(next);
      try {
        localStorage.setItem(`colfilter:${baseId}`, JSON.stringify(next));
      } catch {
        // localStorage indisponível — ignora
      }
    },
    [baseId],
  );
  const colFilterMap = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const [k, arr] of Object.entries(colFilters)) if (Array.isArray(arr) && arr.length) m.set(k, new Set(arr));
    return m;
  }, [colFilters]);
  const [filterPopoverKey, setFilterPopoverKey] = useState<string | null>(null);
  const [filterAnchorRect, setFilterAnchorRect] = useState<DOMRect | null>(null);
  function openFilterPopover(key: string, e: React.MouseEvent) {
    e.stopPropagation();
    setFilterAnchorRect(e.currentTarget.getBoundingClientRect());
    setFilterPopoverKey((prev) => (prev === key ? null : key));
  }

  // Estrutura das colunas (admin): cria/renomeia/move/exclui. Persiste em headers.__cols__.
  const saveCols = useCallback(
    (next: CustomCol[]) => {
      setCustomCols(next);
      broadcastLayoutRef.current({ customCols: next });
      markSaving();
      fetch(apiPath(`/api/bases/${baseId}/colunas`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cols: next }),
      })
        .then((r) => (r.ok ? markSaved() : markSaveError()))
        .catch(() => markSaveError());
    },
    [baseId, markSaving, markSaved, markSaveError],
  );
  // Cria a nova coluna logo depois da coluna selecionada (fixa ou personalizada,
  // tanto faz) — a posição visual das duas é controlada pela mesma ordem
  // unificada (`fieldOrder`). Sem seleção nenhuma, entra no final.
  async function addCustomCol() {
    const label = (await dialog.prompt({ title: "Nova coluna", label: "Nome da nova coluna", confirmLabel: "Criar" }))?.trim();
    if (!label) return;
    const key = `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const anchorKey =
      selBounds && selBounds.startCol === selBounds.endCol ? unifiedCols[selBounds.startCol]?.key ?? null : null;
    const currentOrder = unifiedCols.map((c) => c.key);
    const next = [...currentOrder];
    if (anchorKey) {
      const i = next.indexOf(anchorKey);
      next.splice(i === -1 ? next.length : i + 1, 0, key);
    } else {
      next.push(key);
    }
    changeOrder(next);
    saveCols([...customCols, { key, label }]);
  }
  function renameCustomCol(key: string, label: string) {
    const l = label.trim();
    if (!l) return;
    saveCols(customCols.map((c) => (c.key === key ? { ...c, label: l } : c)));
  }
  // "Validar planilha" (admin): liga/desliga a validação. Ligar cria (ou adota) a coluna
  // Validado; desligar só a oculta (valores e créditos ficam guardados).
  async function alternarValidacao() {
    if (alternandoValidar) return;
    const ativar = !validar;
    const ok = await dialog.confirm(
      ativar
        ? { title: "Validar esta planilha?", message: "Cria a coluna Validado (Sim / Não / –). Cada validação fica registrada em nome de quem a fez, para metas e ranking. Se já existir uma coluna \"Validado\" com Sim/Não, ela será aproveitada.", confirmLabel: "Ligar validação" }
        : { title: "Desligar a validação desta planilha?", message: "A coluna Validado fica oculta e deixa de entrar nos relatórios. Nada é apagado: ao ligar de novo, tudo volta como estava.", confirmLabel: "Desligar", danger: true }
    );
    if (!ok) return;
    setAlternandoValidar(true);
    try {
      const res = await fetch(apiPath(`/api/bases/${baseId}/validacao`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativo: ativar }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Não foi possível alterar a validação.", data.error);
        return;
      }
      setValidar(data.validar);
      setCustomCols(data.cols);
      setHiddenColumns(new Set<string>(data.hidden));
      setDeletedColumns(new Set<string>(data.deleted));
      broadcastLayoutRef.current({ customCols: data.cols, hidden: data.hidden, deleted: data.deleted, validar: data.validar });
      toast.success(data.validar ? "Validação ligada." : "Validação desligada.", data.validar ? (data.adotada ? "A coluna \"Validado\" que já existia foi aproveitada." : "A coluna Validado foi adicionada.") : "A coluna Validado ficou oculta.");
    } catch {
      toast.error("Não foi possível alterar a validação.");
    } finally {
      setAlternandoValidar(false);
    }
  }
  async function deleteCustomCol(key: string) {
    const col = customCols.find((c) => c.key === key);
    if (col?.sistema === "validacao") {
      toast.error("Esta coluna é do sistema.", "Para tirar a validação, desligue \"Validar planilha\" na barra da planilha.");
      return;
    }
    if (!col || !(await dialog.confirm({ title: `Excluir a coluna "${col.label}"?`, message: "Os dados dela serão perdidos.", confirmLabel: "Excluir", danger: true }))) return;
    saveCols(customCols.filter((c) => c.key !== key));
  }
  // Valor de uma célula personalizada (qualquer usuário) — otimista + persiste.
  function saveCustomValue(contactId: string, key: string, valor: string) {
    // Coluna Validado: "–" é o mesmo que vazio (nunca é gravado).
    const ehValidacao = customCols.find((c) => c.key === key)?.sistema === "validacao";
    if (ehValidacao && valor.trim() === "–") valor = "";
    const anterior = customValues[contactId]?.[key] ?? "";
    setCustomValues((prev) => ({ ...prev, [contactId]: { ...(prev[contactId] || {}), [key]: valor } }));
    broadcastRef.current([{ id: contactId, key, value: valor, custom: true }]);
    markSaving();
    fetch(apiPath(`/api/contacts/${contactId}/custom`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ colKey: key, valor }),
    })
      .then(async (r) => {
        if (r.ok) {
          markSaved();
          if (ehValidacao) {
            const data = await r.json().catch(() => ({}));
            if (data.anteriorPor) toast.success("Validação passou para o seu nome.", `Antes estava com ${data.anteriorPor}.`);
          }
        } else {
          markSaveError();
          if (!ehValidacao) {
            reverterFalhas([{ id: contactId, key, enviado: valor, anterior, custom: true }]);
            avisarFalha(r);
          }
          if (ehValidacao) {
            // O servidor recusou (ex.: linha vazia): volta ao valor anterior e explica.
            const data = await r.json().catch(() => ({}));
            toast.error("Não foi possível validar.", data.error);
            setCustomValues((prev) => ({ ...prev, [contactId]: { ...(prev[contactId] || {}), [key]: anterior } }));
            broadcastRef.current([{ id: contactId, key, value: anterior, custom: true }]);
          }
        }
      })
      .catch(() => {
        markSaveError();
        reverterFalhas([{ id: contactId, key, enviado: valor, anterior, custom: true }]);
        avisarFalha(null);
      });
  }
  const fileRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  // Arrastar pra selecionar um intervalo dispara onMouseEnter em toda célula que o
  // cursor cruza — sem isso, cada uma delas re-renderiza a tabela inteira na hora.
  // Junta tudo num só update por frame (~60x/s no máximo, não 1 por célula cruzada).
  const dragFocusRef = useRef<CellRef | null>(null);
  const dragRafPendingRef = useRef(false);
  function scheduleDragFocus(cell: CellRef) {
    dragFocusRef.current = cell;
    if (dragRafPendingRef.current) return;
    dragRafPendingRef.current = true;
    requestAnimationFrame(() => {
      dragRafPendingRef.current = false;
      if (dragFocusRef.current) setFocusCell(dragFocusRef.current);
    });
  }
  // Atalhos comuns de planilha (Ctrl/Cmd+Z/Y = desfazer/refazer, B = negrito,
  // I = itálico) a nível de JANELA — funcionam mesmo sem o foco estar na grade.
  // Guardado em ref para o handler usar sempre os estados/funções atuais.
  const shortcutRef = useRef<(e: KeyboardEvent) => void>(() => {});
  // Broadcast das edições para os outros usuários (tempo real). Guardado em ref para
  // as funções de salvar usarem sempre a versão atual, sem problema de ordem.
  const broadcastRef = useRef<(edits: EditItem[]) => void>(() => {});
  const broadcastReorderRef = useRef<(ids: string[], colKey: string, dir: "asc" | "desc") => void>(() => {});
  // Broadcast de linhas criadas/excluídas e da estrutura da planilha (colunas/mesclas/
  // páginas) — mesmo princípio do broadcastRef acima: refs para as funções de mutação
  // (persistLayout, saveCols, insertRowNear…) sempre chamarem a versão mais atual.
  const broadcastRowsRef = useRef<(payload: Omit<RowsPayload, "from">) => void>(() => {});
  const broadcastLayoutRef = useRef<(payload: Omit<LayoutPayload, "from">) => void>(() => {});

  // Aplica na tela as edições que CHEGAM de outros usuários (sem re-salvar/re-broadcast).
  const applyRemote = useCallback((edits: EditItem[]) => {
    const fixos = edits.filter((e) => !e.custom);
    const custom = edits.filter((e) => e.custom);
    if (fixos.length) {
      setContacts((prev) =>
        prev.map((c) => {
          const mine = fixos.filter((e) => e.id === c.id);
          return mine.length ? mine.reduce<Contact>((acc, e) => ({ ...acc, [e.key]: e.value }), c) : c;
        }),
      );
    }
    if (custom.length) {
      setCustomValues((prev) => {
        const next = { ...prev };
        for (const e of custom) next[e.id] = { ...(next[e.id] || {}), [e.key]: e.value };
        return next;
      });
      if (custom.some((e) => e.key === PAGINA_COL)) setPaginaVer((v) => v + 1);
    }
  }, []);

  // Reordenação COMPARTILHADA (Classificar A→Z/Z→A) chegando de outro usuário —
  // só reorganiza o array local pela nova sequência de ids, sem re-persistir.
  const applyRemoteReorder = useCallback((payload: ReorderPayload) => {
    reorderContactsTo(payload.ids);
    setSortInfo(payload.colKey ? { key: payload.colKey, dir: payload.dir } : null);
  }, []);

  // Aplica na tela uma criação/exclusão de linhas que chega de outro usuário.
  const applyRemoteRows = useCallback((p: RowsPayload) => {
    if (p.op === "delete") {
      const ids = new Set(p.ids || []);
      if (ids.size === 0) return;
      setContacts((prev) => prev.filter((c) => !ids.has(c.id)));
      // Índices de seleção podem ter deslocado — mesma cautela do delete local.
      setAnchorCell(null);
      setFocusCell(null);
      setClip(null);
      return;
    }
    const created = (p.contacts || []) as unknown as Contact[];
    if (created.length === 0) return;
    setContacts((prev) => {
      if (!p.positions) return [...prev, ...created];
      const next = [...prev];
      created
        .map((c, i) => ({ c, pos: p.positions![i] ?? next.length }))
        .sort((a, b) => a.pos - b.pos)
        .forEach(({ c, pos }) => next.splice(Math.min(pos, next.length), 0, c));
      return next;
    });
    setHiddenRowIds((prev) => {
      const next = new Set(prev);
      created.forEach((c) => next.delete(c.id));
      return next;
    });
    aplicarPadroesRef.current(created);
    if (p.formats && Object.keys(p.formats).length) {
      setFormats((prev) => ({ ...prev, ...(p.formats as Record<string, Record<string, CellFmt>>) }));
    }
  }, []);

  // Aplica uma mudança de ESTRUTURA (colunas/mesclas/páginas) vinda de outro usuário —
  // sempre um snapshot do que mudou; nunca reenvia ao servidor (já está salvo lá).
  const applyRemoteLayout = useCallback((p: LayoutPayload) => {
    if (p.order) setFieldOrder(p.order);
    if (p.hidden) setHiddenColumns(new Set(p.hidden));
    if (p.deleted) setDeletedColumns(new Set(p.deleted));
    if (p.customCols) setCustomCols(p.customCols);
    if (p.headerLabels) setHeaderLabels((prev) => ({ ...prev, ...p.headerLabels }));
    if (p.merges) setMerges(p.merges as MergeRegion[]);
    if (p.abas) setAbas(p.abas);
    if (typeof p.validar === "boolean") setValidar(p.validar);
  }, []);

  const { peers, broadcast, broadcastReorder, broadcastRows, broadcastLayout } = useRealtimeSheet(
    baseId, me, applyRemote, applyRemoteReorder, applyRemoteRows, applyRemoteLayout,
  );
  broadcastRef.current = broadcast;
  broadcastReorderRef.current = broadcastReorder;
  broadcastRowsRef.current = broadcastRows;
  broadcastLayoutRef.current = broadcastLayout;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => shortcutRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Zoom da grade (escala do conteúdo) — guardado no navegador. Default 70%.
  const [zoom, setZoom] = useState(0.7);
  useEffect(() => {
    const saved = Number(localStorage.getItem("gridzoom"));
    if (saved > 0) setZoom(saved);
  }, []);
  function changeZoom(v: number) {
    setZoom(v);
    try {
      localStorage.setItem("gridzoom", String(v));
    } catch {
      // localStorage indisponível — ignora
    }
  }

  // Cores automáticas (amarelo = faltam 1–2 células · verde = linha completa): cada pessoa liga/desliga
  // para si; fica lembrado neste navegador. Padrão: ligadas.
  const [coresAuto, setCoresAuto] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem("gridcores") === "0") setCoresAuto(false);
    } catch { /* sem armazenamento: segue ligado */ }
  }, []);
  function changeCores(v: boolean) {
    setCoresAuto(v);
    try { localStorage.setItem("gridcores", v ? "1" : "0"); } catch { /* ignora */ }
  }

  // Densidade das linhas — também guardada no navegador. Default compacta.
  useEffect(() => {
    const saved = localStorage.getItem("griddensity");
    if (saved === "compacta" || saved === "normal" || saved === "ampla") setDensity(saved);
  }, []);
  function changeDensity(v: "compacta" | "normal" | "ampla") {
    setDensity(v);
    try {
      localStorage.setItem("griddensity", v);
    } catch {
      // localStorage indisponível — ignora
    }
  }

  // Largura das colunas — ajustável (arrastar a borda / duplo-clique p/ ajustar)
  // e guardada por base no navegador (localStorage), sem mexer no banco.
  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`colw:${baseId}`);
      if (saved) setColWidths(JSON.parse(saved));
    } catch {
      // localStorage indisponível ou JSON inválido — ignora
    }
  }, [baseId]);

  // Ordem das colunas — reordenável arrastando a letra da coluna. COMPARTILHADA
  // com o time (Base.headers.__order__): antes era localStorage, então cada
  // navegador via uma ordem e a exportação não tinha como saber qual era a certa.
  const [fieldOrder, setFieldOrder] = useState<string[]>(initialOrder);
  const changeOrder = useCallback(
    (visibleKeys: string[]) => {
      // Colunas ocultas também precisam de posição guardada, senão voltam pro
      // fim quando forem reexibidas.
      const todas = [...CONTACT_FIELDS.map((f) => f.key), ...customCols.map((c) => c.key)];
      const full = completeOrder(visibleKeys, todas);
      setFieldOrder(full);
      persistLayout({ order: full });
      return full;
    },
    [customCols, persistLayout],
  );
  // Uma única ref/handler de arrastar para QUALQUER coluna (fixa ou
  // personalizada) — dá pra soltar uma sobre a outra livremente, pois as
  // duas compartilham a mesma ordem visual unificada (`fieldOrder`).
  const dragColKeyRef = useRef<string | null>(null);
  function handleColumnDrop(targetKey: string) {
    const draggedKey = dragColKeyRef.current;
    dragColKeyRef.current = null;
    if (!draggedKey || draggedKey === targetKey) return;
    const currentOrder = unifiedCols.map((c) => c.key);
    const from = currentOrder.indexOf(draggedKey);
    const to = currentOrder.indexOf(targetKey);
    if (from === -1 || to === -1) return;
    const next = [...currentOrder];
    next.splice(from, 1);
    next.splice(to, 0, draggedKey);
    changeOrder(next);
  }

  // Arrastar o número da linha reordena as linhas (só nesta tela/sessão —
  // não existe campo de ordenação manual no banco ainda).
  const dragRowIdRef = useRef<string | null>(null);
  function handleRowDrop(targetId: string) {
    const draggedId = dragRowIdRef.current;
    dragRowIdRef.current = null;
    if (!draggedId || draggedId === targetId) return;
    setContacts((prev) => {
      const from = prev.findIndex((c) => c.id === draggedId);
      const to = prev.findIndex((c) => c.id === targetId);
      if (from === -1 || to === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }
  const colW = (col: { key: string; width?: number }) => colWidths[col.key] ?? col.width ?? 150;
  function startColResize(e: React.MouseEvent, col: { key: string; width?: number }) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = colW(col);
    const onMove = (ev: MouseEvent) => {
      const w = Math.max(60, Math.min(700, startW + (ev.clientX - startX)));
      setColWidths((prev) => ({ ...prev, [col.key]: w }));
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      setColWidths((prev) => {
        try {
          localStorage.setItem(`colw:${baseId}`, JSON.stringify(prev));
        } catch {
          // ignora
        }
        return prev;
      });
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }
  function autoFitColumn(col: { key: string; width?: number; label: string }) {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return;
    ctx.font = "14px ui-sans-serif, system-ui, sans-serif";
    let max = ctx.measureText(headerLabelFor(col.key, col.label)).width;
    for (const c of visible) {
      const v = (c as unknown as Record<string, string | null>)[col.key] || "";
      const w = ctx.measureText(v).width;
      if (w > max) max = w;
    }
    // Largura do conteúdo + 15% de folga à direita + padding, com limites.
    const width = Math.min(560, Math.max(80, Math.round(max * 1.15) + 28));
    setColWidths((prev) => {
      const next = { ...prev, [col.key]: width };
      try {
        localStorage.setItem(`colw:${baseId}`, JSON.stringify(next));
      } catch {
        // ignora
      }
      return next;
    });
  }

  const fmtOf = (id: string, key: string): CellFmt => formats[id]?.[key] || {};
  const padY = density === "compacta" ? "py-0.5" : density === "ampla" ? "py-2.5" : "py-1";

  const ALL = "__all__";
  const NO_UF = "__no_uf__";
  const headerLabelFor = useCallback(
    (key: string, fallback: string) => headerLabels[key] || fallback,
    [headerLabels]
  );
  // Ordem visual UNIFICADA (fixas + personalizadas intercaladas): usada tanto
  // pra desenhar a grade quanto pelo motor de seleção/navegação/copiar-colar/
  // desfazer — colunas personalizadas são colunas de verdade, só o local onde
  // o valor mora (contato vs. tabela própria) muda, via `cellValue`/`saveCellValue`.
  //
  // Vem de orderColumns (src/lib/base-columns.ts) — a MESMA função que a
  // exportação usa no servidor, para o CSV nunca mais divergir da tela.
  type UnifiedCol =
    | { kind: "native"; key: string; nativeIndex: number; field: (typeof CONTACT_FIELDS)[number] }
    | { kind: "custom"; key: string; col: CustomCol };
  const unifiedCols = useMemo<UnifiedCol[]>(() => {
    // nativeIndex = posição entre as colunas fixas visíveis (usado só pelo
    // congelamento da primeira coluna).
    let n = 0;
    const nativeIdx = new Map<string, number>();
    for (const f of CONTACT_FIELDS) if (!hiddenColumns.has(f.key)) nativeIdx.set(f.key, n++);
    return orderColumns({
      cols: customCols,
      order: fieldOrder,
      hidden: hiddenColumns,
    }).map((c) =>
      c.kind === "custom"
        ? { kind: "custom", key: c.key, col: c.col }
        : { kind: "native", key: c.key, nativeIndex: nativeIdx.get(c.key) ?? 0, field: c.field }
    );
  }, [customCols, fieldOrder, hiddenColumns]);
  const unifiedIndexOf = useMemo(() => {
    const m = new Map<string, number>();
    unifiedCols.forEach((c, i) => m.set(c.key, i));
    return m;
  }, [unifiedCols]);
  const unifiedKeys = useMemo(() => unifiedCols.map((c) => c.key), [unifiedCols]);
  // Toda coluna personalizada participa do MESMO motor de seleção/edição/histórico
  // das fixas; só o local onde o valor mora (e o endpoint que salva) muda.
  const customKeySet = useMemo(() => new Set(customCols.map((c) => c.key)), [customCols]);
  const cellValue = useCallback(
    (contact: Contact, key: string): string =>
      customKeySet.has(key) ? customValOf(contact.id, key) : (contact[key] as string) || "",
    [customKeySet, customValOf]
  );
  const exigidasRef = useRef<Set<string>>(new Set());
  // Aviso (no máximo 1 a cada 8 s) quando alguém grava só hífen: não conta como preenchido.
  const ultimoAvisoTraco = useRef(0);
  function avisarTraco() {
    if (Date.now() - ultimoAvisoTraco.current < 8000) return;
    ultimoAvisoTraco.current = Date.now();
    toast.error("Só hífen não conta como preenchido", `A linha não conclui. Se a informação não existe, escreva "${NAO_POSSUI}".`);
  }
  // Estado decide a ABA da linha. Só entra UF (sigla ou nome, gravado como sigla); um site ou
  // texto solto no Estado mandava a linha para uma aba nova ("HT", "Sem UF") e ela sumia da tela.
  // Apagar o estado de uma linha que tem estado também é recusado (ela iria para "Sem UF").
  const contactsRef = useRef(contacts);
  contactsRef.current = contacts;

  // GRAVAÇÃO RECUSADA: antes a V1 só mudava o indicador do título. O valor ficava na tela (e na
  // dos colegas) como se estivesse salvo e sumia ao recarregar. Agora avisa com a mensagem do
  // servidor e volta a célula ao valor anterior, só se ela ainda estiver com o valor enviado
  // (não desfaz algo que a pessoa ou um colega escreveu depois).
  type Falha = { id: string; key: string; enviado: string; anterior: string; custom: boolean };
  async function avisarFalha(res: Response | null) {
    if (res?.status === 401) {
      toast.error("Sua sessão terminou: nada está sendo salvo.", "Recarregue a página e entre de novo.");
      return;
    }
    const d = res ? await res.json().catch(() => ({})) : {};
    toast.error("Não foi possível salvar.", (d as { error?: string })?.error || "Verifique a internet. A célula voltou ao valor anterior.");
  }
  function reverterFalhas(itens: Falha[]) {
    const voltam = itens.filter((i) =>
      i.custom
        ? (customValuesRef.current[i.id]?.[i.key] ?? "") === i.enviado
        : String(contactsRef.current.find((c) => c.id === i.id)?.[i.key] ?? "") === i.enviado
    );
    if (!voltam.length) return;
    const nat = voltam.filter((i) => !i.custom), cus = voltam.filter((i) => i.custom);
    if (nat.length) setContacts((prev) => prev.map((c) => {
      const m = nat.filter((i) => i.id === c.id);
      return m.length ? m.reduce<Contact>((n, i) => ({ ...n, [i.key]: i.anterior }), c) : c;
    }));
    if (cus.length) setCustomValues((prev) => {
      const n = { ...prev };
      for (const i of cus) n[i.id] = { ...(n[i.id] || {}), [i.key]: i.anterior };
      return n;
    });
    broadcastRef.current(voltam.map((i) => ({ id: i.id, key: i.key, value: i.anterior, custom: i.custom || undefined })));
  }
  const avisoEstado = useRef(0);
  function estadoAceito(id: string, value: string, avisar = true): string | null {
    const e = estadoDaCelula(value);
    const atual = String(contactsRef.current.find((c) => c.id === id)?.estado || "").trim();
    const aviso = (t: string, d: string) => {
      if (!avisar || Date.now() - avisoEstado.current < 4000) return;
      avisoEstado.current = Date.now();
      toast.error(t, d);
    };
    if (!e.ok) {
      aviso("Isso não é um estado", 'A coluna Estado só aceita a UF, como "SE" ou "Sergipe". O texto parece ser de outra coluna (site, telefone…).');
      return null;
    }
    if (!e.valor && atual) {
      aviso("O Estado não pode ficar vazio", "Sem estado a linha sai desta aba. Para mudar, escreva a nova UF.");
      return null;
    }
    if (!e.valor) return "";
    // Mesmo estado escrito de outro jeito ("se", "Sergipe"): não muda nada, a linha fica na aba.
    if (ufSiglaEstrita(atual) === e.valor) return atual;
    // Estado diferente: grava no MESMO formato que a planilha já usa para essa UF ("Bahia" ou
    // "BA"), para a linha cair na aba que já existe e não abrir uma aba repetida.
    const jaUsado = contactsRef.current.find((c) => ufSiglaEstrita(String(c.estado || "")) === e.valor)?.estado;
    return jaUsado ? String(jaUsado).trim() : e.valor;
  }
  const saveCellValue = useCallback(
    (id: string, key: string, value: string) => {
      if (key === "estado") {
        const v = estadoAceito(id, value);
        if (v === null) return;
        value = v;
      }
      if (soTracos(value) && exigidasRef.current.has(key)) avisarTraco();
      if (customKeySet.has(key)) saveCustomValue(id, key, value);
      else saveCell(id, key, value);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [customKeySet]
  );

  // Heurística: coluna "numérica" quando a maioria dos valores não vazios vira número
  // (removendo separador de milhar, ex.: "125.861"). Ordena como número nesse caso;
  // senão, ordena como texto (localeCompare pt-BR).
  function parseNumericLoose(v: string): number | null {
    const s = v.trim().replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".");
    if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  function isNumericColumn(key: string): boolean {
    const amostra = contacts.slice(0, 200).map((c) => cellValue(c, key)).filter((v) => v.trim());
    if (amostra.length === 0) return false;
    const numericos = amostra.filter((v) => parseNumericLoose(v) !== null).length;
    return numericos / amostra.length >= 0.8;
  }

  // Salva a nova ordem no servidor (Contact.ordem + Base.headers.__sortBy__).
  // sort=null só persiste a ordem das linhas e LIMPA o indicador de coluna ativa
  // (usado pelo desfazer, ao reverter para antes do primeiro "Classificar").
  function persistOrder(ids: string[], sort: { key: string; dir: "asc" | "desc" } | null) {
    markSaving();
    fetch(apiPath(`/api/bases/${baseId}/ordenar`), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ colKey: sort?.key ?? null, dir: sort?.dir ?? "asc", ids }),
    })
      .then((r) => (r.ok ? markSaved() : markSaveError()))
      .catch(() => markSaveError());
  }

  // Ordenação COMPARTILHADA (Classificar A→Z/Z→A no cabeçalho): reorganiza `contacts`,
  // persiste e avisa os outros usuários em tempo real. Entra no histórico (Ctrl+Z desfaz).
  // Reorganiza `contacts` para seguir exatamente esta sequência de ids — usado pelo
  // desfazer/refazer da ordenação e ao aplicar uma reordenação vinda de outro usuário.
  function reorderContactsTo(ids: string[]) {
    setContacts((prev) => {
      const byId = new Map(prev.map((c) => [c.id, c]));
      const reordered = ids.map((id) => byId.get(id)).filter((c): c is Contact => !!c);
      const idSet = new Set(ids);
      const resto = prev.filter((c) => !idSet.has(c.id));
      return [...reordered, ...resto];
    });
  }

  function sortBy(key: string, dir: "asc" | "desc") {
    const numeric = isNumericColumn(key);
    const vazios: Contact[] = [];
    const comValor: Contact[] = [];
    for (const c of contacts) (cellValue(c, key).trim() ? comValor : vazios).push(c);
    const cmp = (a: Contact, b: Contact) => {
      const va = cellValue(a, key);
      const vb = cellValue(b, key);
      if (numeric) {
        const na = parseNumericLoose(va) ?? 0;
        const nb = parseNumericLoose(vb) ?? 0;
        return dir === "asc" ? na - nb : nb - na;
      }
      const r = va.localeCompare(vb, "pt-BR", { sensitivity: "base", numeric: true });
      return dir === "asc" ? r : -r;
    };
    const ordenado = [...comValor].sort(cmp);
    const novaOrdem = [...ordenado, ...vazios]; // vazios sempre por último, nas duas direções

    const prevIds = contacts.map((c) => c.id);
    const nextIds = novaOrdem.map((c) => c.id);
    const prevSort = sortInfo;
    const nextSort = { key, dir } as const;

    setContacts(novaOrdem);
    setSortInfo(nextSort);
    setHistory((items) => [...items, { kind: "sort" as const, prevIds, nextIds, prevSort, nextSort }].slice(-100));
    setRedoStack([]);
    persistOrder(nextIds, nextSort);
    broadcastReorderRef.current(nextIds, key, dir);
    setFilterPopoverKey(null);
  }

  // Valores únicos presentes na coluna (para o popover de filtro) + contagem.
  function uniqueValuesFor(key: string): { value: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const c of contacts) {
      const v = cellValue(c, key);
      counts.set(v, (counts.get(v) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => a.value.localeCompare(b.value, "pt-BR", { sensitivity: "base", numeric: true }));
  }

  // Filtro por valores é PESSOAL (só neste navegador) — não entra no histórico.
  function applyColumnFilter(key: string, selected: Set<string> | null) {
    const next = { ...colFilters };
    if (selected === null) delete next[key];
    else next[key] = Array.from(selected);
    setColFilters(next);
    setFilterPopoverKey(null);
  }
  function clearColumnFilter(key: string) {
    const next = { ...colFilters };
    delete next[key];
    setColFilters(next);
    setFilterPopoverKey(null);
  }

  // Ícone no cabeçalho (fixas + personalizadas): abre o popover de Classificar/Filtrar.
  // Destacado quando a coluna tem filtro ativo; mostra ▲/▼ quando é a coluna da
  // ordenação compartilhada atual.
  function renderFilterIcon(key: string, colLabel: string) {
    const hasFilter = colFilterMap.has(key);
    const isSortCol = sortInfo?.key === key;
    return (
      <>
        <button
          type="button"
          onClick={(e) => openFilterPopover(key, e)}
          title="Classificar e filtrar"
          className={`absolute right-0.5 top-1/2 z-10 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md border shadow-sm hover:bg-slate-50 ${
            hasFilter || isSortCol ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-300 bg-white text-slate-600"
          }`}
        >
          {isSortCol ? (
            <span className="text-xs font-bold leading-none">{sortInfo?.dir === "asc" ? "▲" : "▼"}</span>
          ) : (
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 5h16l-6 8v5l-4 2v-7L4 5Z" strokeLinejoin="round" />
            </svg>
          )}
        </button>
        {filterPopoverKey === key && filterAnchorRect && (
          <ColumnFilterPopover
            label={colLabel}
            anchorRect={filterAnchorRect}
            values={uniqueValuesFor(key)}
            selected={colFilterMap.get(key) ?? null}
            sortDir={sortInfo?.key === key ? sortInfo.dir : null}
            onSort={(dir) => sortBy(key, dir)}
            onApply={(sel) => applyColumnFilter(key, sel)}
            onClear={() => clearColumnFilter(key)}
            onClose={() => setFilterPopoverKey(null)}
          />
        )}
      </>
    );
  }

  // "Em qual aba está esta linha": a PÁGINA LIVRE atribuída a ela (chave "p:<nome>") ou, se não
  // tiver, a UF (como sempre foi). A página fica num valor reservado (__pagina__), sem coluna nova.
  const ufOf = useCallback(
    (c: Contact) => {
      const pg = customValues[c.id]?.[PAGINA_COL];
      if (pg) return PREFIXO_PAGINA + pg;
      return ((c.estado as string) || "").trim().toUpperCase() || NO_UF;
    },
    [customValues],
  );
  // Muda quando alguma linha troca de página (mover): faz a lista visível recalcular na hora.
  const [paginaVer, setPaginaVer] = useState(0);

  // Filtro por situação do telefone (nomenclatura do CRM).
  const [phoneFilter] = useState<string>("all");
  const matchesPhone = useCallback(
    (c: Contact) => (phoneFilter === "all" ? true : c.status === phoneFilter),
    [phoneFilter],
  );

  // Abre já na primeira UF presente (carrega rápido mesmo com muitas linhas).
  const firstUf = useMemo(() => {
    const ufs = Array.from(
      new Set(
        initialContacts.map((c) => ((c.estado as string) || "").trim().toUpperCase()).filter(Boolean)
      )
    ).sort();
    return ufs[0] || ALL;
  }, [initialContacts]);
  const [tab, setTab] = useState(firstUf);

  // O CSV sai da visão ativa: aba de UF + região (quando veio de um card).
  // As colunas o servidor já resolve sozinho (headers.__cols__/__order__/__hidden__).
  const [listaEditorKey, setListaEditorKey] = useState<string | null>(null); // coluna cujo TIPO está sendo editado (admin)
  const [exportOpen, setExportOpen] = useState(false);
  const [exportSel, setExportSel] = useState<Set<string>>(new Set());


  // Páginas criadas à mão (guardadas em headers.__abas__) — existem mesmo sem
  // nenhuma linha ainda. A lista de abas é a UNIÃO delas com as UFs derivadas
  // dos contatos, então tudo que já existia continua aparecendo igual.
  // Planilha validada (toggle do admin): tem a coluna Validado (Sim / Não / –).
  const [validar, setValidar] = useState(initialValidar);
  const [alternandoValidar, setAlternandoValidar] = useState(false);
  const [abas, setAbas] = useState<string[]>([...initialAbas, ...initialPaginas.map((n) => PREFIXO_PAGINA + n)]);
  const allUfs = useMemo(() => {
    const set = new Set<string>(abas);
    for (const c of contacts) {
      const uf = ufOf(c);
      // "Sem UF" só vira aba se houver linha COM DADO sem estado — senão uma
      // planilha recém-criada (só linhas em branco) abriria com uma aba órfã.
      if (uf === NO_UF && isRowVazia(c as unknown as Record<string, unknown>, customValues[c.id])) continue;
      set.add(uf);
    }
    const grupo = (k: string) => (k === NO_UF ? 2 : k.startsWith(PREFIXO_PAGINA) ? 1 : 0);
    return Array.from(set).sort((a, b) => grupo(a) - grupo(b) || a.localeCompare(b));
  }, [contacts, abas, customValues, ufOf]);

  // Total por aba, ignorando as linhas ainda em branco (as que a planilha cria
  // sozinha) — senão criar uma página faria o total pular de 0 para 50 sem
  // ninguém ter preenchido nada.
  const estados = useMemo(() => {
    const counts = new Map<string, number>();
    for (const uf of allUfs) counts.set(uf, 0);
    for (const c of contacts) {
      if (!matchesPhone(c)) continue;
      if (isRowVazia(c as unknown as Record<string, unknown>, customValues[c.id])) continue;
      counts.set(ufOf(c), (counts.get(ufOf(c)) || 0) + 1);
    }
    return allUfs.map((uf) => [uf, counts.get(uf) || 0] as [string, number]);
  }, [contacts, allUfs, matchesPhone, customValues, ufOf]);

  // Quantas linhas de cada UF já estão "preenchidas" (mesma régua do cabeçalho
  // da tela, em src/lib/completude.ts) — mostrado nas abas como preenchidos/total.
  // Acompanha o filtro de telefone ativo, igual ao total acima; a aba "Todas"
  // não usa isso (continua só com o total).
  const estadosCompletos = useMemo(() => {
    const customKeys = customCols.filter((c) => c.sistema !== "validacao").map((c) => c.key).filter((k) => !hiddenColumns.has(k));
    const counts = new Map<string, number>();
    for (const uf of allUfs) counts.set(uf, 0);
    for (const c of contacts) {
      if (!matchesPhone(c)) continue;
      if (!isCompleteVisivel(c as unknown as ReqRow, hiddenColumns)) continue;
      if (!customsCompletos(customKeys, customValues[c.id])) continue;
      counts.set(ufOf(c), (counts.get(ufOf(c)) || 0) + 1);
    }
    return counts;
  }, [contacts, allUfs, matchesPhone, customCols, customValues, hiddenColumns, ufOf]);

  // Contador do topo ("X concluídos / Y a preencher"): reflete a ABA atual
  // (Todas ou uma UF específica), não a base inteira — antes era um número fixo
  // calculado só no servidor; agora acompanha a página selecionada.
  const headerCounts = useMemo(() => {
    const customKeys = customCols.filter((c) => c.sistema !== "validacao").map((c) => c.key).filter((k) => !hiddenColumns.has(k));
    let concluidos = 0;
    let comDado = 0;
    for (const c of contacts) {
      if (tab !== ALL && ufOf(c) !== tab) continue;
      if (!matchesPhone(c)) continue;
      if (isRowVazia(c as unknown as Record<string, unknown>, customValues[c.id])) continue;
      comDado++;
      if (isCompleteVisivel(c as unknown as ReqRow, hiddenColumns) && customsCompletos(customKeys, customValues[c.id])) {
        concluidos++;
      }
    }
    return { concluidos, aPreencher: comDado - concluidos };
  }, [contacts, tab, matchesPhone, customValues, customCols, hiddenColumns, ufOf]);

  // Resumo de validação da ABA atual (só quando a planilha é validada): Sim · Não · a validar.
  const validacaoCounts = useMemo(() => {
    const vcol = validar ? customCols.find((c) => c.sistema === "validacao") : null;
    if (!vcol) return null;
    let sim = 0, nao = 0, aValidar = 0;
    for (const c of contacts) {
      if (tab !== ALL && ufOf(c) !== tab) continue;
      if (!matchesPhone(c)) continue;
      if (isRowVazia(c as unknown as Record<string, unknown>, customValues[c.id])) continue;
      const v = valorDeValidacao(customValues[c.id]?.[vcol.key]);
      if (v === "sim") sim++;
      else if (v === "nao") nao++;
      else aValidar++;
    }
    return { sim, nao, aValidar };
  }, [validar, contacts, tab, matchesPhone, customValues, customCols, ufOf]);

  // ---- Criar/excluir página (aba) ----
  // A faixa de abas tem rolagem própria (overflow-x), que recorta qualquer menu
  // ancorado dentro dela. Por isso o seletor de UF sai num portal com posição
  // fixa, ancorado no retângulo do botão — mesmo padrão do ColumnFilterPopover.
  const [novaAbaRect, setNovaAbaRect] = useState<DOMRect | null>(null);
  const [criandoAba, setCriandoAba] = useState(false);

  // ---- Páginas LIVRES (nome qualquer) ----
  const [paginaMenu, setPaginaMenu] = useState<{ nome: string; x: number; y: number } | null>(null);
  const [moverIds, setMoverIds] = useState<string[] | null>(null);
  const paginasLivres = abas.filter((a) => a.startsWith(PREFIXO_PAGINA)).map((a) => a.slice(PREFIXO_PAGINA.length));

  // Atribui (ou tira, com nome null) linhas de uma página: tela local + avisa os colegas.
  function atribuirPaginaLocal(ids: string[], nome: string | null) {
    if (ids.length === 0) return;
    setCustomValues((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        const cur = { ...(next[id] || {}) };
        if (nome) cur[PAGINA_COL] = nome;
        else delete cur[PAGINA_COL];
        next[id] = cur;
      }
      return next;
    });
    setPaginaVer((v) => v + 1);
    broadcastRef.current(ids.map((id) => ({ id, key: PAGINA_COL, value: nome ?? "", custom: true })));
  }

  async function criarPaginaLivre() {
    setNovaAbaRect(null);
    const nome = (await dialog.prompt({ title: "Nova página", label: "Nome da página", message: "Pode ser qualquer nome — ex.: Capitais, Prioridade, Revisar.", confirmLabel: "Criar" }))?.trim();
    if (!nome) return;
    setCriandoAba(true);
    markSaving();
    try {
      const res = await fetch(apiPath(`/api/bases/${baseId}/paginas`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Não foi possível criar a página.", data.error);
        markSaveError();
        return;
      }
      const chave = PREFIXO_PAGINA + data.nome;
      setAbas((prev) => {
        const next = prev.includes(chave) ? prev : [...prev, chave];
        broadcastLayoutRef.current({ abas: next });
        return next;
      });
      const criadas = (data.criadas || []) as Contact[];
      if (criadas.length) {
        setContacts((prev) => [...prev, ...criadas]);
        broadcastRowsRef.current({ op: "insert", contacts: criadas });
        atribuirPaginaLocal(criadas.map((c) => c.id), data.nome);
      }
      setTab(chave);
      markSaved();
      toast.success("Página criada.", `"${data.nome}" — para colocar linhas nela, selecione e use "Mover para página…" (botão direito).`);
    } catch (e) {
      toast.error("Não foi possível criar a página.", (e as Error).message);
      markSaveError();
    } finally {
      setCriandoAba(false);
    }
  }

  async function renomearPagina(nome: string) {
    setPaginaMenu(null);
    const novo = (await dialog.prompt({ title: "Renomear página", label: "Novo nome", defaultValue: nome, confirmLabel: "Renomear" }))?.trim();
    if (!novo || novo === nome) return;
    markSaving();
    const res = await fetch(apiPath(`/api/bases/${baseId}/paginas`), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, novo }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("Não foi possível renomear.", data.error);
      markSaveError();
      return;
    }
    const antiga = PREFIXO_PAGINA + nome;
    const nova = PREFIXO_PAGINA + data.nome;
    const afetados = Object.entries(customValues).filter(([, v]) => v[PAGINA_COL] === nome).map(([id]) => id);
    setAbas((prev) => {
      const next = prev.map((a) => (a === antiga ? nova : a));
      broadcastLayoutRef.current({ abas: next });
      return next;
    });
    atribuirPaginaLocal(afetados, data.nome);
    if (tab === antiga) setTab(nova);
    markSaved();
  }

  async function excluirPaginaLivre(nome: string) {
    setPaginaMenu(null);
    if (!(await dialog.confirm({ title: `Excluir a página "${nome}"?`, message: "As linhas NÃO são apagadas: só saem da página e continuam em \"Todas\".", confirmLabel: "Excluir página", danger: true }))) return;
    markSaving();
    const res = await fetch(apiPath(`/api/bases/${baseId}/paginas`), { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome }) });
    if (!res.ok) {
      toast.error("Não foi possível excluir a página.");
      markSaveError();
      return;
    }
    const chave = PREFIXO_PAGINA + nome;
    const afetados = Object.entries(customValues).filter(([, v]) => v[PAGINA_COL] === nome).map(([id]) => id);
    setAbas((prev) => {
      const next = prev.filter((a) => a !== chave);
      broadcastLayoutRef.current({ abas: next });
      return next;
    });
    atribuirPaginaLocal(afetados, null);
    if (tab === chave) setTab(ALL);
    markSaved();
  }

  function abrirMover(indices: number[]) {
    const ids = indices.map((i) => visible[i]?.id).filter(Boolean) as string[];
    setMenu(null);
    if (ids.length === 0) return;
    if (paginasLivres.length === 0) {
      toast.error("Ainda não há páginas.", 'Crie uma com o botão "+" no rodapé (Página com nome livre).');
      return;
    }
    setMoverIds(ids);
  }

  async function moverParaPagina(nome: string | null) {
    const ids = moverIds;
    setMoverIds(null);
    if (!ids) return;
    markSaving();
    const res = await fetch(apiPath(`/api/bases/${baseId}/paginas/mover`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, nome }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("Não foi possível mover.", data.error);
      markSaveError();
      return;
    }
    atribuirPaginaLocal(data.ids as string[], nome);
    markSaved();
    toast.success(nome ? `${data.movidas} linha(s) movida(s) para "${nome}".` : `${data.movidas} linha(s) tirada(s) da página.`);
  }

  async function criarAba(uf: string) {
    setCriandoAba(true);
    setNovaAbaRect(null);
    markSaving();
    try {
      const res = await fetch(apiPath(`/api/bases/${baseId}/abas`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uf, regiao }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Não foi possível criar a página.", data.error);
        markSaveError();
        return;
      }
      setAbas((prev) => {
        const next = prev.includes(uf) ? prev : [...prev, uf];
        broadcastLayoutRef.current({ abas: next });
        return next;
      });
      if (Array.isArray(data.criadas) && data.criadas.length) {
        setContacts((prev) => [...prev, ...(data.criadas as Contact[])]);
        broadcastRowsRef.current({ op: "insert", contacts: data.criadas as Contact[] });
      }
      setTab(uf);
      markSaved();
    } catch (e) {
      toast.error("Não foi possível criar a página.", (e as Error).message);
      markSaveError();
    } finally {
      setCriandoAba(false);
    }
  }

  async function excluirAba(uf: string) {
    if (!(await dialog.confirm({ title: `Excluir a página ${uf}?`, message: "Só funciona se ela não tiver linhas preenchidas.", confirmLabel: "Excluir", danger: true }))) return;
    markSaving();
    try {
      const res = await fetch(apiPath(`/api/bases/${baseId}/abas`), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uf }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Não foi possível excluir a página.", data.error);
        markSaveError();
        return;
      }
      setAbas((prev) => {
        const next = prev.filter((a) => a !== uf);
        broadcastLayoutRef.current({ abas: next });
        return next;
      });
      setContacts((prev) => prev.filter((c) => ufOf(c) !== uf));
      if (tab === uf) setTab(ALL);
      markSaved();
    } catch (e) {
      toast.error("Não foi possível excluir a página.", (e as Error).message);
      markSaveError();
    }
  }

  // Total da aba "Todas" também acompanha o filtro (e também ignora as vazias).
  const filteredTotal = useMemo(
    () =>
      contacts.filter(
        (c) => matchesPhone(c) && !isRowVazia(c as unknown as Record<string, unknown>, customValues[c.id])
      ).length,
    [contacts, matchesPhone, customValues]
  );

  // Contagem GLOBAL por status (soma de todos os estados da base).
  // Chave de associação: muda só quando contatos são adicionados/removidos.
  const membershipKey = useMemo(() => contacts.map((c) => c.id).join("|"), [contacts]);

  // IDs das linhas visíveis (aba/filtro/busca) — "congelados" enquanto se edita:
  // editar ou limpar uma célula NÃO remove a linha da visão atual (igual ao Excel).
  // Só recalcula ao trocar de aba/filtro/busca ou adicionar/remover linhas.
  const exigidas = useMemo(() => chavesExigidas(hiddenColumns, customCols), [hiddenColumns, customCols]);
  const exigidasSet = useMemo(() => new Set(exigidas), [exigidas]);
  exigidasRef.current = exigidasSet;
  // Valores lidos por ref: editar (ou um colega editar) uma célula NÃO reaplica os filtros. Antes,
  // qualquer mudança numa coluna personalizada recalculava a lista e a linha recém-preenchida
  // podia sumir da tela, deslocando as de baixo.
  const cellValueRef = useRef(cellValue);
  cellValueRef.current = cellValue;
  const visibleIds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts
      .filter((c) => tab === ALL || ufOf(c) === tab)
      .filter(matchesPhone)
      .filter((c) => !hiddenRowIds.has(c.id))
      .filter((c) => !q || CONTACT_FIELDS.some((f) => String(c[f.key] || "").toLowerCase().includes(q)))
      .filter((c) => {
        // Filtro por valores (pessoal) — coluna só entra em colFilterMap quando ativa.
        for (const [key, set] of colFilterMap) if (!set.has(cellValueRef.current(c, key))) return false;
        return true;
      })
      .filter((c) => {
        // Filtro de escrita: linhas com pelo menos uma célula da régua com hífen / escrita suspeita.
        if (filtroEscrita === "todas") return true;
        return exigidas.some((k) => {
          const v = cellValueRef.current(c, k);
          if (filtroEscrita === "traco") return soTracos(v);
          const m = suspeitasEscrita(v);
          return filtroEscrita === "grafia" ? m.length > 0 : m.includes(filtroEscrita);
        });
      })
      .map((c) => c.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, phoneFilter, search, membershipKey, hiddenRowIds, colFilterMap, paginaVer, filtroEscrita, exigidas]);

  // Mapa id -> contato ATUAL (para a tela refletir as edições na hora).
  const contactById = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);

  const visible = useMemo(
    () => visibleIds.map((id) => contactById.get(id)).filter((c): c is Contact => Boolean(c)),
    [visibleIds, contactById]
  );

  // A seleção (e a célula em edição) segue a CIDADE, não a posição: se um colega insere, apaga ou
  // reordena linhas, o cursor vai junto com a linha. Antes, o índice ficava parado e a pessoa
  // passava a digitar na cidade vizinha sem perceber.
  const idsAntes = useRef(visibleIds);
  useLayoutEffect(() => {
    const antes = idsAntes.current;
    idsAntes.current = visibleIds;
    if (antes === visibleIds) return;
    const pos = new Map(visibleIds.map((id, i) => [id, i]));
    const nova = (r: number) => (antes[r] !== undefined ? pos.get(antes[r]) : undefined);
    const remapear = (c: CellRef | null) => { if (!c) return c; const r = nova(c.row); return r === undefined ? null : r === c.row ? c : { row: r, col: c.col }; };
    setAnchorCell(remapear);
    setFocusCell(remapear);
    setEditingCell(remapear);
    setClip(null);
  }, [visibleIds]);

  // Linha ativa (onde está o cursor) avisada para fora da planilha por um evento do navegador.
  // Quem quiser escuta (ex.: o painel de notas da V2); sem ouvinte, não faz nada.
  const linhaAtivaId = focusCell ? visible[focusCell.row]?.id ?? null : null;
  const linhaAtivaCidade = focusCell ? String(visible[focusCell.row]?.cidade || "") : "";
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("planilha:linha-ativa", { detail: { baseId, contactId: linhaAtivaId, cidade: linhaAtivaCidade } }));
  }, [baseId, linhaAtivaId, linhaAtivaCidade]);

  // Estado de cada linha visível para as cores automáticas e para o botão "a preencher".
  // Mesma régua de "completa" do resto do sistema (visíveis + personalizadas, sem o Validado).
  const estadoPorLinha = useMemo(
    () => visible.map((c) => estadoDaLinha(exigidas, (k) => cellValue(c, k), isRowVazia(c as unknown as Record<string, unknown>, customValues[c.id]))),
    [visible, exigidas, cellValue, customValues]
  );

  // Traduz as mesclas (por id/chave) para a visão atual: em quais posições há um
  // span (rowSpan/colSpan) e quais células devem ser PULADAS por estarem cobertas.
  // Uma mescla só vale na visão se todas as suas linhas/colunas estão presentes E
  // contíguas (sem filtro/busca/aba separando) — senão é ignorada (sem perder dados).
  const mergeLayout = useMemo(() => {
    const spanAt = new Map<string, { rowSpan: number; colSpan: number; anchorId: string; anchorKey: string }>();
    const skip = new Set<string>();
    if (merges.length === 0) return { spanAt, skip };
    const idToRow = new Map(visible.map((c, i) => [c.id, i] as const));
    for (const m of merges) {
      const rows = m.rowIds.map((id) => idToRow.get(id)).filter((x): x is number => x !== undefined);
      const cols = m.colKeys.map((k) => unifiedIndexOf.get(k)).filter((x): x is number => x !== undefined);
      if (rows.length !== m.rowIds.length || cols.length !== m.colKeys.length) continue;
      rows.sort((a, b) => a - b);
      cols.sort((a, b) => a - b);
      const contiguous = (arr: number[]) => arr.every((v, i) => i === 0 || v === arr[i - 1] + 1);
      if (!contiguous(rows) || !contiguous(cols)) continue;
      const top = rows[0];
      const left = cols[0];
      spanAt.set(`${top}:${left}`, { rowSpan: rows.length, colSpan: cols.length, anchorId: m.anchorId, anchorKey: m.anchorKey });
      for (const r of rows) for (const c of cols) if (!(r === top && c === left)) skip.add(`${r}:${c}`);
    }
    return { spanAt, skip };
  }, [merges, visible, unifiedIndexOf]);

  // Rola a tela para acompanhar a célula selecionada (setas/Tab/Enter/edição) —
  // só o mínimo necessário pra ela ficar visível, sem recentralizar à força.
  // Roda em rAF pra garantir que o React já terminou de renderizar a célula-alvo.
  //
  // IMPORTANTE: só dispara quando a CÉLULA-ALVO muda (linha/coluna/edição) — nunca por
  // mudança de dados. Antes dependia de `mergeLayout`, que é recalculado a cada atualização
  // de contatos (edição própria ou de outra pessoa em tempo real): com uma célula selecionada,
  // qualquer atualização puxava a tela de volta a ela enquanto a pessoa rolava para outro lado.
  const mergeLayoutRef = useRef(mergeLayout);
  mergeLayoutRef.current = mergeLayout;
  const alvoRolagem = editingCell || focusCell;
  const alvoRow = alvoRolagem?.row;
  const alvoCol = alvoRolagem?.col;
  const alvoEditando = !!editingCell;
  useEffect(() => {
    if (alvoRow === undefined || alvoCol === undefined) return;
    const mergeLayout = mergeLayoutRef.current;
    let row = alvoRow;
    let col = alvoCol;
    // Célula coberta por mescla não tem elemento próprio no DOM — rola até a
    // célula-âncora do merge (que é quem realmente é renderizada).
    if (mergeLayout.skip.has(`${row}:${col}`)) {
      for (const [key, span] of mergeLayout.spanAt) {
        const [top, left] = key.split(":").map(Number);
        if (row >= top && row < top + span.rowSpan && col >= left && col < left + span.colSpan) {
          row = top;
          col = left;
          break;
        }
      }
    }
    requestAnimationFrame(() => {
      const grid = gridRef.current;
      const el = grid?.querySelector(`[data-grid-cell="${row}:${col}"]`);
      if (!grid || !el) return;
      if (centralizarRef.current) {
        // "a preencher": leva a célula para o MEIO da área visível (descontando cabeçalho e nº da linha).
        centralizarRef.current = false;
        const headH = grid.querySelector("thead")?.getBoundingClientRect().height ?? 0;
        const colW = grid.querySelector("tbody .sticky.left-0")?.getBoundingClientRect().width ?? 0;
        const g = grid.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        grid.scrollTo({
          top: grid.scrollTop + (r.top + r.height / 2) - (g.top + headH + (g.height - headH) / 2),
          left: grid.scrollLeft + (r.left + r.width / 2) - (g.left + colW + (g.width - colW) / 2),
          behavior: "smooth",
        });
        return;
      }
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      // scrollIntoView não sabe que o cabeçalho (sticky top) e a coluna de
      // número da linha (sticky left) cobrem parte da área "visível" — sem
      // isso, a célula pode ficar escondida atrás deles justo na borda.
      const headEl = grid.querySelector("thead");
      const stickyColEl = grid.querySelector("tbody .sticky.left-0");
      const headerH = headEl?.getBoundingClientRect().height ?? 0;
      const stickyColW = stickyColEl?.getBoundingClientRect().width ?? 0;
      const gridRect = grid.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (elRect.top < gridRect.top + headerH) {
        grid.scrollTop -= gridRect.top + headerH - elRect.top;
      }
      if (elRect.left < gridRect.left + stickyColW) {
        grid.scrollLeft -= gridRect.left + stickyColW - elRect.left;
      }
    });
  }, [alvoRow, alvoCol, alvoEditando]);

  // Limpa a seleção quando o conjunto visível muda (troca de aba/filtro/busca):
  // os índices anchor/focus apontam para posições em `visible` e, sem isso,
  // passariam a referenciar contatos diferentes dos exibidos.
  useEffect(() => {
    setAnchorCell(null);
    setFocusCell(null);
    setEditingCell(null);
    setClip(null);
  }, [tab, phoneFilter, search]);

  async function saveHeaderLabel(key: string, fallback: string, nextRaw: string) {
    const next = nextRaw.trim() || fallback;
    const prev = headerLabelFor(key, fallback);
    if (next === prev) return;

    setHeaderLabels((labels) => ({ ...labels, [key]: next }));
    broadcastLayoutRef.current({ headerLabels: { [key]: next } });
    markSaving();

    try {
      const res = await fetch(apiPath(`/api/bases/${baseId}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ headers: { [key]: next } }),
      });

      if (!res.ok) throw new Error(`Erro ${res.status}`);
      markSaved();
    } catch (err) {
      setHeaderLabels((labels) => ({ ...labels, [key]: prev }));
      markSaveError();
      toast.error("Não foi possível salvar o cabeçalho.", (err as Error).message);
    }
  }

  // Encerra o arraste de seleção mesmo quando o botão é solto fora da grade.
  useEffect(() => {
    const onUp = () => setIsDragging(false);
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  }, []);

  // Fecha o menu de contexto ao apertar Esc ou rolar a página/grade.
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    const onScroll = () => setMenu(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [menu]);

  // Aplica um lote de alterações (na direção "prev" ou "next"): atualiza a tela
  // e persiste no servidor agrupando por contato. Usado por desfazer/refazer.
  async function applyBatch(edits: CellEdit[], useNext: boolean) {
  if (edits.length === 0) return;

  const nativeEdits = edits.filter((e) => !customKeySet.has(e.key));
  const customEdits = edits.filter((e) => customKeySet.has(e.key));

  if (nativeEdits.length) {
    setContacts((prev) =>
      prev.map((contact) => {
        const mine = nativeEdits.filter((edit) => edit.id === contact.id);
        if (mine.length === 0) return contact;
        return mine.reduce<Contact>(
          (acc, edit) => ({ ...acc, [edit.key]: useNext ? edit.next : edit.prev }),
          contact
        );
      })
    );
  }
  if (customEdits.length) {
    setCustomValues((prev) => {
      const next = { ...prev };
      for (const edit of customEdits) {
        next[edit.id] = { ...(next[edit.id] || {}), [edit.key]: useNext ? edit.next : edit.prev };
      }
      return next;
    });
  }
  broadcastRef.current(
    edits.map((e) => ({ id: e.id, key: e.key, value: useNext ? e.next : e.prev, custom: customKeySet.has(e.key) }))
  );

  const byId = new Map<string, Record<string, string>>();
  for (const edit of nativeEdits) {
    const data = byId.get(edit.id) || {};
    data[edit.key] = useNext ? edit.next : edit.prev;
    byId.set(edit.id, data);
  }

  markSaving();
  if (edits.length >= MINIMO_LOTE && !edits.some((e) => customCols.find((c) => c.key === e.key)?.sistema === "validacao")) {
    const r = await salvarLote(edits.map((e) => ({ id: e.id, key: e.key, valor: useNext ? e.next : e.prev })));
    if (!r.falhas.size) markSaved();
    else {
      markSaveError();
      if (r.status === 401) toast.error("Sua sessão terminou: nada está sendo salvo.", "Recarregue a página e entre de novo.");
      else toast.error(`${r.falhas.size} ${r.falhas.size === 1 ? "célula não foi salva" : "células não foram salvas"}.`, r.erro || "Tente de novo.");
    }
    return;
  }
  try {
    const results = await Promise.all([
      ...Array.from(byId).map(([id, data]) =>
        fetch(apiPath(`/api/contacts/${id}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        })
      ),
      ...customEdits.map((edit) =>
        fetch(apiPath(`/api/contacts/${edit.id}/custom`), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ colKey: edit.key, valor: useNext ? edit.next : edit.prev }),
        })
      ),
    ]);
    if (results.every((r) => r.ok)) {
      markSaved();
    } else {
      markSaveError();
      avisarFalha(results.find((r) => !r.ok) ?? null);
    }
  } catch {
    markSaveError();
    avisarFalha(null);
  }
}

  // Registra um lote no histórico (descartando o "refazer" pendente).
  function recordBatch(edits: CellEdit[]) {
  const real = edits.filter((edit) => edit.prev !== edit.next);
  if (real.length === 0) return;
  setHistory((items) => [...items, { kind: "cells" as const, edits: real }].slice(-100));
  setRedoStack([]);
}

  function recordEdit(edit: CellEdit) {
    recordBatch([edit]);
  }

  // Registra uma inserção de linhas no histórico (para desfazer/refazer).
  function recordInsert(created: Contact[], positions: number[]) {
    if (created.length === 0) return;
    setHistory((items) => [...items, { kind: "insert" as const, contacts: created, formats: {}, positions }].slice(-100));
    setRedoStack([]);
  }

  // Registra uma exclusão de linhas no histórico (para desfazer/refazer).
  function recordDelete(
    deleted: Contact[],
    deletedFormats: Record<string, Record<string, CellFmt>>,
    positions: number[]
  ) {
    if (deleted.length === 0) return;
    setHistory((items) => [...items, { kind: "delete" as const, contacts: deleted, formats: deletedFormats, positions }].slice(-100));
    setRedoStack([]);
  }

  // Aplica/desfaz uma exclusão: redelete=true exclui de novo; false restaura.
  async function applyDeleteBatch(
    action: { contacts: Contact[]; formats: Record<string, Record<string, CellFmt>>; positions: number[] },
    redelete: boolean
  ) {
    const ids = action.contacts.map((c) => c.id);
    markSaving();
    if (redelete) {
      setContacts((prev) => prev.filter((c) => !ids.includes(c.id)));
      setAnchorCell(null);
      setFocusCell(null);
      broadcastRowsRef.current({ op: "delete", ids });
    } else {
      // Restaura cada linha na POSIÇÃO ORIGINAL (não no fim). Inserir em ordem crescente
      // de posição recoloca os índices certos ao desfazer (LIFO logo após a exclusão).
      setContacts((prev) => {
        const next = [...prev];
        action.contacts
          .map((c, i) => ({ c, pos: action.positions[i] ?? next.length }))
          .sort((a, b) => a.pos - b.pos)
          .forEach(({ c, pos }) => next.splice(Math.min(pos, next.length), 0, c));
        return next;
      });
      if (Object.keys(action.formats).length) setFormats((prev) => ({ ...prev, ...action.formats }));
      broadcastRowsRef.current({ op: "insert", contacts: action.contacts, positions: action.positions, formats: action.formats });
    }
    try {
      const results = await Promise.all(
        ids.map((id) =>
          fetch(apiPath(redelete ? `/api/contacts/${id}` : `/api/contacts/${id}/restore`), {
            method: redelete ? "DELETE" : "POST",
          })
        )
      );
      if (results.every((r) => r.ok)) markSaved();
      else markSaveError();
    } catch {
      markSaveError();
    }
  }

  async function undo() {
  if (history.length === 0) return;
  const action = history[history.length - 1];
  setHistory((items) => items.slice(0, -1));
  setRedoStack((items) => [...items, action]);

  if (action.kind === "cells") applyBatch(action.edits, false);
  else if (action.kind === "formats") applyFormatBatch(action.edits, false);
  else if (action.kind === "delete") applyDeleteBatch(action, false); // restaura as linhas excluídas
  else if (action.kind === "insert") applyDeleteBatch(action, true); // insert: desfazer = excluir as linhas criadas
  else if (action.kind === "coldelete") {
    // desfazer excluir coluna: restaura os valores e mostra a(s) coluna(s) de novo.
    if (action.edits.length) applyBatch(action.edits, false);
    const next = new Set(hiddenColumns);
    action.colKeys.forEach((k) => next.delete(k));
    changeHidden(next);
    const del = new Set(deletedColumns);
    action.colKeys.forEach((k) => del.delete(k));
    changeDeleted(del);
  }
  else if (action.kind === "sort") {
    // desfazer ordenação: volta a ordem anterior (e o indicador de coluna anterior).
    reorderContactsTo(action.prevIds);
    setSortInfo(action.prevSort);
    persistOrder(action.prevIds, action.prevSort);
    broadcastReorderRef.current(action.prevIds, action.prevSort?.key ?? "", action.prevSort?.dir ?? "asc");
  }
  else {
    // merge: volta ao conjunto de mesclas anterior e restaura os valores limpos.
    saveMerges(action.prevMerges);
    if (action.edits.length) applyBatch(action.edits, false);
  }

  setClip(null);
}

  async function redo() {
  if (redoStack.length === 0) return;
  const action = redoStack[redoStack.length - 1];
  setRedoStack((items) => items.slice(0, -1));
  setHistory((items) => [...items, action]);

  if (action.kind === "cells") applyBatch(action.edits, true);
  else if (action.kind === "formats") applyFormatBatch(action.edits, true);
  else if (action.kind === "delete") applyDeleteBatch(action, true); // exclui de novo
  else if (action.kind === "insert") applyDeleteBatch(action, false); // insert: refazer = restaurar as linhas
  else if (action.kind === "coldelete") {
    // refazer excluir coluna: limpa de novo e oculta.
    if (action.edits.length) applyBatch(action.edits, true);
    const next = new Set(hiddenColumns);
    action.colKeys.forEach((k) => next.add(k));
    changeHidden(next);
    const del = new Set(deletedColumns);
    action.colKeys.forEach((k) => del.add(k));
    changeDeleted(del);
  }
  else if (action.kind === "sort") {
    // refazer ordenação: aplica a ordem seguinte de novo.
    reorderContactsTo(action.nextIds);
    setSortInfo(action.nextSort);
    persistOrder(action.nextIds, action.nextSort);
    broadcastReorderRef.current(action.nextIds, action.nextSort.key, action.nextSort.dir);
  }
  else {
    // merge: reaplica o conjunto de mesclas e limpa de novo as células não-âncora.
    saveMerges(action.nextMerges);
    if (action.edits.length) applyBatch(action.edits, true);
  }

  setClip(null);
}

  // Recorta: copia para a área de transferência e MARCA as células (tracejado).
  // NÃO apaga agora — a origem só é limpa quando o usuário colar (mover).
  async function cutSelectedCells() {
    if (selectedCells.length === 0 || !selBounds) return;
    const tsv = buildSelectionTSV();
    try {
      await navigator.clipboard.writeText(tsv);
    } catch {
      /* segue mesmo sem clipboard do SO */
    }
    setClip({
      mode: "cut",
      rect: { ...selBounds },
      cells: selectedCells.map((c) => ({ id: c.contact.id, key: c.key })),
    });
  }

  // Depois de colar: se havia um RECORTE marcado, apaga a origem (que não foi
  // sobrescrita pelo destino) e remove a marca. Cópia mantém a marca até Esc.
  async function afterPaste(written: Array<{ id: string; key: string; value: string }>) {
    if (clip?.mode === "cut") {
      const dest = new Set(written.map((u) => `${u.id}::${u.key}`));
      const toClear = clip.cells.filter((c) => !dest.has(`${c.id}::${c.key}`));
      if (toClear.length) {
        await persistCells(toClear.map((c) => ({ id: c.id, key: c.key, value: "" })));
      }
      setClip(null);
    }
  }

  async function pasteFromClipboard() {
    if (!anchorCell || !focusCell) return;
    // Cola a partir do canto superior-esquerdo da seleção (igual ao Ctrl+V).
    const startRow = Math.min(anchorCell.row, focusCell.row);
    const startCol = Math.min(anchorCell.col, focusCell.col);
    let text = "";
    try { text = await navigator.clipboard.readText(); } catch { setCaixaColar({ row: startRow, col: startCol, transpose: false, rect: selBounds }); return; }
    if (text) await afterPaste(await pasteGrid(startRow, startCol, text, false, selBounds));
  }

  // "Colar especial": valores apenas (igual ao colar normal, sem formatação) ou transposto.
  async function pasteSpecial(transpose: boolean) {
    if (!anchorCell || !focusCell) return;
    const startRow = Math.min(anchorCell.row, focusCell.row);
    const startCol = Math.min(anchorCell.col, focusCell.col);
    let text = "";
    try { text = await navigator.clipboard.readText(); } catch { setCaixaColar({ row: startRow, col: startCol, transpose, rect: selBounds }); return; }
    if (text) await afterPaste(await pasteGrid(startRow, startCol, text, transpose, selBounds));
  }

  // Abre o menu de contexto (botão direito) na posição do cursor.
  function openContextMenu(e: React.MouseEvent, rowIndex: number, colIndex: number) {
    e.preventDefault();
    commitActiveEdit();
    if (!isSelected(rowIndex, colIndex)) {
      setEditingCell(null);
      setAnchorCell({ row: rowIndex, col: colIndex });
      setFocusCell({ row: rowIndex, col: colIndex });
    }
    setPasteSpecialOpen(false);
  setMenu({ type: "cell", x: e.clientX, y: e.clientY });
}

function openColumnContextMenu(e: React.MouseEvent, colIndex: number) {
  e.preventDefault();
  e.stopPropagation();
  // Mantém a seleção só se ela for mesmo de COLUNAS (cobre todas as linhas) e o clique
  // cair dentro dela. Se a seleção atual for ortogonal (ex.: uma linha inteira, que
  // também cobre todas as colunas), reseta para esta coluna — senão "Limpar/Ocultar N
  // colunas" agiria sobre a grade inteira.
  const keepCols =
    !!selBounds &&
    selBounds.startRow === 0 &&
    selBounds.endRow === visible.length - 1 &&
    colIndex >= selBounds.startCol &&
    colIndex <= selBounds.endCol;
  if (!keepCols) selectColumn(colIndex, e.shiftKey);
  if (!canEditHeaders) return; // LDR só preenche: não altera a estrutura das colunas
  setPasteSpecialOpen(false);
  setMenu({ type: "column", x: e.clientX, y: e.clientY, col: colIndex });
}

function openRowContextMenu(e: React.MouseEvent, rowIndex: number) {
  e.preventDefault();
  e.stopPropagation();
  // Mantém a seleção só se ela for mesmo de LINHAS (cobre todas as colunas) e o clique
  // cair dentro dela. Se a seleção atual for ortogonal (ex.: uma coluna inteira, que
  // cobre todas as linhas), reseta para esta linha — senão "Excluir N linhas" apagaria
  // a grade inteira.
  const keepRows =
    !!selBounds &&
    selBounds.startCol === 0 &&
    selBounds.endCol === unifiedCols.length - 1 &&
    rowIndex >= selBounds.startRow &&
    rowIndex <= selBounds.endRow;
  if (!keepRows) selectRow(rowIndex, e.shiftKey);
  setPasteSpecialOpen(false);
  setMenu({ type: "row", x: e.clientX, y: e.clientY, row: rowIndex });
}

  // ---- Formatação por célula (estilo planilha) ----
  
function selectionAllHave(pred: (fmt: CellFmt) => boolean) {
  return selectedCells.length > 0 && selectedCells.every((cell) => pred(fmtOf(cell.contact.id, cell.key)));
}

function isSameFormat(a: CellFmt, b: CellFmt) {
  return JSON.stringify(a || {}) === JSON.stringify(b || {});
}

function recordFormatBatch(edits: FormatEdit[]) {
  const real = edits.filter((edit) => !isSameFormat(edit.prev, edit.next));
  if (real.length === 0) return;
  setHistory((items) => [...items, { kind: "formats" as const, edits: real }].slice(-100));
  setRedoStack([]);
}

  async function persistFormatRows(nextFormats: Record<string, Record<string, CellFmt>>, ids: string[]) {
    markSaving();
    try {
      const results = await Promise.all(
        Array.from(new Set(ids)).map((id) =>
          fetch(apiPath(`/api/contacts/${id}`), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ formats: nextFormats[id] || null }),
          })
        )
      );
      if (results.every((r) => r.ok)) markSaved();
      else markSaveError();
    } catch {
      markSaveError();
    }
  }

function applyFormatBatch(edits: FormatEdit[], useNext: boolean) {
  if (edits.length === 0) return;
  let snapshot: Record<string, Record<string, CellFmt>> = {};
  const touched = new Set<string>();

  setFormats((prev) => {
    const next: Record<string, Record<string, CellFmt>> = { ...prev };
    for (const edit of edits) {
      const row = { ...(next[edit.id] || {}) };
      row[edit.key] = { ...(useNext ? edit.next : edit.prev) };
      next[edit.id] = row;
      touched.add(edit.id);
    }
    snapshot = next;
    return next;
  });

  queueMicrotask(() => persistFormatRows(snapshot, Array.from(touched)));
}

function applyFormat(producer: (current: CellFmt) => CellFmt) {
  if (selectedCells.length === 0) return;

  const edits: FormatEdit[] = [];
  const touched = new Set<string>();
  let snapshot: Record<string, Record<string, CellFmt>> = {};

  setFormats((prev) => {
    const next: Record<string, Record<string, CellFmt>> = { ...prev };
    for (const cell of selectedCells) {
      const prevFmt = { ...fmtOf(cell.contact.id, cell.key) };
      const nextFmt = { ...producer(prevFmt) };
      edits.push({ id: cell.contact.id, key: cell.key, prev: prevFmt, next: nextFmt });
      next[cell.contact.id] = { ...(next[cell.contact.id] || {}), [cell.key]: nextFmt };
      touched.add(cell.contact.id);
    }
    snapshot = next;
    return next;
  });

  recordFormatBatch(edits);
  queueMicrotask(() => persistFormatRows(snapshot, Array.from(touched)));
  focusGrid();
}

function toggleBold() {
  const on = !selectionAllHave((fmt) => !!fmt.b);
  applyFormat((fmt) => ({ ...fmt, b: on }));
}

function toggleItalic() {
  const on = !selectionAllHave((fmt) => !!fmt.i);
  applyFormat((fmt) => ({ ...fmt, i: on }));
}

function toggleStrike() {
  const on = !selectionAllHave((fmt) => !!fmt.s);
  applyFormat((fmt) => ({ ...fmt, s: on }));
}

  // Mantém o handler de atalhos de janela sempre com as funções/estado atuais.
  shortcutRef.current = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const el = document.activeElement as HTMLElement | null;
    const tag = el?.tagName;
    // Digitando num campo (busca, cabeçalho, editor de célula): deixa o navegador agir.
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
    const k = e.key.toLowerCase();
    if (k === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (k === "y") {
      e.preventDefault();
      redo();
    } else if (k === "b") {
      e.preventDefault();
      toggleBold();
    } else if (k === "i") {
      e.preventDefault();
      toggleItalic();
    }
  };

function setTextColor(color: string) {
  applyFormat((fmt) => ({ ...fmt, color }));
}

function setFillColor(bg: string) {
  applyFormat((fmt) => ({ ...fmt, bg }));
}

function setAlign(align: CellFmt["align"]) {
  applyFormat((fmt) => ({ ...fmt, align }));
}


  const selectedCells = useMemo(() => {
    if (!anchorCell || !focusCell) return [];

    const startRow = Math.min(anchorCell.row, focusCell.row);
    const endRow = Math.max(anchorCell.row, focusCell.row);
    const startCol = Math.min(anchorCell.col, focusCell.col);
    const endCol = Math.max(anchorCell.col, focusCell.col);
    const cells: Array<CellRef & { contact: Contact; key: string }> = [];

    for (let row = startRow; row <= endRow; row++) {
      const contact = visible[row];
      if (!contact) continue;
      for (let col = startCol; col <= endCol; col++) {
        const key = unifiedKeys[col];
        if (key) cells.push({ row, col, contact, key });
      }
    }

    return cells;
  }, [anchorCell, unifiedKeys, focusCell, visible]);

  const selectedCount = selectedCells.length;

  // Limites do retângulo selecionado — usado para destacar células, números de linha e letras de coluna.
  const selBounds = useMemo(() => {
    if (!anchorCell || !focusCell) return null;
    return {
      startRow: Math.min(anchorCell.row, focusCell.row),
      endRow: Math.max(anchorCell.row, focusCell.row),
      startCol: Math.min(anchorCell.col, focusCell.col),
      endCol: Math.max(anchorCell.col, focusCell.col),
    };
  }, [anchorCell, focusCell]);

  // Quantidade de linhas/colunas (e seus índices) no retângulo selecionado — usado
  // pelo menu do botão direito para "Inserir/Excluir N linhas" e "Ocultar/Limpar N colunas".
  const selRows = selBounds ? selBounds.endRow - selBounds.startRow + 1 : 0;
  const selCols = selBounds ? selBounds.endCol - selBounds.startCol + 1 : 0;
  const selRowIndices = selBounds
    ? Array.from({ length: selRows }, (_, i) => selBounds.startRow + i)
    : [];
  const selColIndices = selBounds
    ? Array.from({ length: selCols }, (_, i) => selBounds.startCol + i)
    : [];

  function isSelected(row: number, col: number) {
    if (!selBounds) return false;
    return (
      row >= selBounds.startRow &&
      row <= selBounds.endRow &&
      col >= selBounds.startCol &&
      col <= selBounds.endCol
    );
  }

  // Devolve o foco do teclado para a grade (para navegar com as setas após editar/colar).
  function focusGrid() {
    requestAnimationFrame(() => gridRef.current?.focus());
  }

  function selectCell(row: number, col: number, extend = false) {
    const next = { row, col };
    if (extend && anchorCell) {
      setFocusCell(next);
    } else {
      setAnchorCell(next);
      setFocusCell(next);
    }
  }

  // Botão amarelo ("a preencher"): vai para a próxima célula que falta (a cada clique, a seguinte).
  const centralizarRef = useRef(false);
  function irParaPendente() {
    const ponto = proximaCelulaQueFalta(
      estadoPorLinha.map((estado) => ({ estado })),
      (k) => unifiedIndexOf.get(k),
      focusCell
    );
    if (!ponto) {
      toast.success("Nada faltando aqui.", "Todas as linhas com dados desta página estão completas.");
      return;
    }
    centralizarRef.current = true;
    selectCell(ponto.row, ponto.col);
    focusGrid();
    // Se a seleção não mudou (mesma célula), o efeito de rolagem não roda: limpa o pedido.
    setTimeout(() => { centralizarRef.current = false; }, 400);
  }

  function selectAndFocus(row: number, col: number) {
    selectCell(row, col);
    focusGrid();
  }

  // Entra no modo de edição da célula. `seed` = caractere digitado que inicia a edição.
  function startEditing(row: number, col: number, seed: string | null = null) {
    setClip(null); // editar cancela a marca de copiar/recortar
    setAnchorCell({ row, col });
    setFocusCell({ row, col });
    setEditSeed(seed);
    setEditingCell({ row, col });
  }

  function stopEditing(refocus = true) {
    setEditingCell(null);
    setEditSeed(null);
    if (refocus) focusGrid();
  }

  // Salva uma edição em andamento antes de mudar a seleção por outro caminho
  // (clicar nº da linha, letra da coluna, "selecionar tudo"). Sem isso, o
  // preventDefault do mousedown impediria o blur/salvamento da célula.
  function commitActiveEdit() {
    if (editingCell && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  // Seleciona uma linha inteira (clicando no número da linha).
  function selectRow(row: number, extend = false) {
    if (visible.length === 0 || unifiedCols.length === 0) return;
    commitActiveEdit();
    setEditingCell(null);
    if (extend && anchorCell) {
      setAnchorCell({ row: anchorCell.row, col: 0 });
      setFocusCell({ row, col: unifiedCols.length - 1 });
    } else {
      setAnchorCell({ row, col: 0 });
      setFocusCell({ row, col: unifiedCols.length - 1 });
    }
    focusGrid();
  }

  // Seleciona uma coluna inteira (clicando na letra da coluna) — funciona
  // igual pra fixa ou personalizada, já que as duas vivem no mesmo índice unificado.
  function selectColumn(col: number, extend = false) {
    if (visible.length === 0) return;
    commitActiveEdit();
    setEditingCell(null);
    if (extend && anchorCell) {
      setAnchorCell({ row: 0, col: anchorCell.col });
      setFocusCell({ row: visible.length - 1, col });
    } else {
      setAnchorCell({ row: 0, col });
      setFocusCell({ row: visible.length - 1, col });
    }
    focusGrid();
  }

  // Seleciona tudo (clicando no canto superior esquerdo).
  function selectAll() {
    if (visible.length === 0 || unifiedCols.length === 0) return;
    commitActiveEdit();
    setEditingCell(null);
    setAnchorCell({ row: 0, col: 0 });
    setFocusCell({ row: visible.length - 1, col: unifiedCols.length - 1 });
    focusGrid();
  }

// Limpa o conteúdo de N colunas inteiras (todas as linhas visíveis) num lote só.
async function clearColumns(colIndices: number[]) {
  const keys = colIndices.map((i) => unifiedKeys[i]).filter(Boolean) as string[];
  if (keys.length === 0) return;
  const edits = visible
    .flatMap((contact) =>
      keys.map((key) => ({
        id: contact.id,
        key,
        prev: cellValue(contact, key),
        next: "",
      }))
    )
    .filter((edit) => edit.prev !== "");
  if (edits.length === 0) {
    setMenu(null);
    return;
  }
  recordBatch(edits);
  await applyBatch(edits, true);
  setMenu(null);
}

// Oculta N colunas da visão de uma vez (os campos continuam no banco — ou,
// no caso das personalizadas, na tabela delas).
function hideColumns(colIndices: number[]) {
  const keys = colIndices.map((i) => unifiedKeys[i]).filter(Boolean) as string[];
  if (keys.length === 0) return;
  const next = new Set(hiddenColumns);
  keys.forEach((k) => next.add(k));
  changeHidden(next);
  setAnchorCell(null);
  setFocusCell(null);
  setClip(null);
  setMenu(null);
}

// Excluir coluna (só admin — o menu de coluna já é admin-only): limpa o conteúdo E
// oculta a(s) coluna(s) como UMA ação. Desfazer (Ctrl+Z) restaura tudo (valores + colunas).
async function excluirColunas(colIndices: number[]) {
  const keys = colIndices.map((i) => unifiedKeys[i]).filter(Boolean) as string[];
  if (keys.length === 0) return;
  if (keys.some((k) => customCols.find((c) => c.key === k)?.sistema === "validacao")) {
    toast.error("A coluna Validado é do sistema.", "Para tirar a validação, desligue \"Validar planilha\" na barra da planilha.");
    setMenu(null);
    return;
  }
  const nomes = colIndices
    .map((i) => {
      const item = unifiedCols[i];
      if (!item) return "";
      return item.kind === "custom" ? item.col.label : headerLabelFor(item.key, item.field.label);
    })
    .filter(Boolean);
  const msg =
    keys.length > 1
      ? `Excluir ${keys.length} colunas (${nomes.join(", ")})?`
      : `Excluir a coluna "${nomes[0]}"?`;
  if (!(await dialog.confirm({ title: msg, message: 'Apaga o conteúdo em todas as linhas e remove a coluna da planilha (não volta por "Mostrar ocultas"). Só dá pra desfazer agora, com Ctrl+Z.', confirmLabel: "Excluir", danger: true }))) {
    setMenu(null);
    return;
  }
  const edits = visible
    .flatMap((contact) => keys.map((key) => ({ id: contact.id, key, prev: cellValue(contact, key), next: "" })))
    .filter((edit) => edit.prev !== "");
  setHistory((prev) => [...prev, { kind: "coldelete" as const, edits, colKeys: keys }].slice(-100));
  setRedoStack([]);
  if (edits.length) await applyBatch(edits, true);
  const ocultas = new Set(hiddenColumns);
  keys.forEach((k) => ocultas.add(k));
  changeHidden(ocultas);
  const excluidas = new Set(deletedColumns);
  keys.forEach((k) => excluidas.add(k));
  changeDeleted(excluidas);
  setAnchorCell(null);
  setFocusCell(null);
  setClip(null);
  setMenu(null);
}

function showAllColumns() {
  changeHidden(new Set(deletedColumns));
  setAnchorCell(null);
  setFocusCell(null);
}

async function insertRowNear(rowIndex: number, side: "above" | "below", count = 1) {
  setClip(null);
  const emPagina = tab.startsWith(PREFIXO_PAGINA) ? tab.slice(PREFIXO_PAGINA.length) : null;
  const estado = tab !== ALL && tab !== NO_UF && !emPagina ? tab : undefined;
  // Cria N contatos novos (N = linhas selecionadas, estilo Excel).
  const created: Contact[] = [];
  for (let i = 0; i < Math.max(1, count); i++) {
    const res = await fetch(apiPath("/api/contacts"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseId, estado, regiao, pagina: emPagina }),
    });
    if (!res.ok) {
      toast.error("Não foi possível inserir a linha.");
      break;
    }
    created.push(await res.json());
  }

  if (created.length === 0) {
    setMenu(null);
    return;
  }

  const reference = visible[rowIndex];
  // Calcula a posição de inserção a partir do estado atual para também registrar no
  // histórico (desfazer/refazer) as posições onde cada nova linha entrou.
  const referenceIndex = reference ? contacts.findIndex((contact) => contact.id === reference.id) : -1;
  const insertAt = referenceIndex < 0 ? contacts.length : referenceIndex + (side === "below" ? 1 : 0);
  setContacts((prev) => {
    const at = referenceIndex < 0 ? prev.length : Math.min(insertAt, prev.length);
    return [...prev.slice(0, at), ...created, ...prev.slice(at)];
  });
  setHiddenRowIds((prev) => {
    const next = new Set(prev);
    created.forEach((c) => next.delete(c.id));
    return next;
  });
  aplicarPadroes(created);
  if (emPagina) atribuirPaginaLocal(created.map((c) => c.id), emPagina);
  const positions = created.map((_, i) => insertAt + i);
  recordInsert(created, positions);
  broadcastRowsRef.current({ op: "insert", contacts: created, positions });
  setMenu(null);
  selectAndFocus(rowIndex + (side === "below" ? 1 : 0), 0);
  markSaved();
}

// Exclui N linhas de uma vez (N = linhas selecionadas). Registra para desfazer.
async function deleteRows(rowIndices: number[]) {
  const targets = Array.from(new Set(rowIndices))
    .map((i) => visible[i])
    .filter((c): c is Contact => Boolean(c));
  if (targets.length === 0) return;
  if (!(await dialog.confirm({ title: targets.length > 1 ? `Excluir ${targets.length} linhas?` : "Excluir esta linha?", confirmLabel: "Excluir", danger: true }))) {
    setMenu(null);
    return;
  }
  markSaving();
  const results = await Promise.all(
    targets.map((c) => fetch(apiPath(`/api/contacts/${c.id}`), { method: "DELETE" }))
  );
  if (!results.every((r) => r.ok)) {
    markSaveError();
    toast.error("Não foi possível excluir todas as linhas.", "Verifique suas permissões.");
    setMenu(null);
    return;
  }
  const deletedFormats: Record<string, Record<string, CellFmt>> = {};
  for (const c of targets) if (formats[c.id]) deletedFormats[c.id] = formats[c.id];
  // Posição original de cada alvo no array `contacts` (antes de remover), para restaurar no lugar.
  const posOf = new Map(contacts.map((c, i) => [c.id, i]));
  const positions = targets.map((c) => posOf.get(c.id) ?? contacts.length);
  recordDelete(targets, deletedFormats, positions);
  const ids = new Set(targets.map((c) => c.id));
  setContacts((prev) => prev.filter((c) => !ids.has(c.id)));
  broadcastRowsRef.current({ op: "delete", ids: [...ids] });
  setHiddenRowIds((prev) => {
    const next = new Set(prev);
    ids.forEach((id) => next.delete(id));
    return next;
  });
  setAnchorCell(null);
  setFocusCell(null);
  setClip(null);
  setMenu(null);
  markSaved();
}

// Oculta N linhas da visão (N = linhas selecionadas; os contatos continuam no banco).
function hideRows(rowIndices: number[]) {
  const ids = rowIndices.map((i) => visible[i]?.id).filter(Boolean) as string[];
  if (ids.length === 0) return;

  setHiddenRowIds((prev) => {
    const next = new Set(prev);
    ids.forEach((id) => next.add(id));
    return next;
  });
  setAnchorCell(null);
  setFocusCell(null);
  setClip(null);
  setMenu(null);
}

async function saveCell(id: string, key: string, value: string) {
    const anterior = String(contactsRef.current.find((c) => c.id === id)?.[key] ?? "");
    setContacts((prev) =>
      prev.map((c) => (c.id === id ? { ...c, [key]: value } : c))
    );
    broadcastRef.current([{ id, key, value }]);
    markSaving();
    try {
      const res = await fetch(apiPath(`/api/contacts/${id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      if (res.ok) {
        markSaved();
      } else {
        markSaveError();
        reverterFalhas([{ id, key, enviado: value, anterior, custom: false }]);
        avisarFalha(res);
      }
    } catch {
      markSaveError();
      reverterFalhas([{ id, key, enviado: value, anterior, custom: false }]);
      avisarFalha(null);
    }
  }

  async function persistCells(todas: Array<{ id: string; key: string; value: string }>) {
    // Coluna de lista suspensa: valor fora da lista é RECUSADO (colar/digitar). Vazio pode.
    // Estado: normaliza para a sigla e recusa o que não é UF (ver estadoAceito).
    let estadosRecusados = 0;
    const normalizadas = todas.flatMap((u) => {
      if (u.key !== "estado") return [u];
      const v = estadoAceito(u.id, u.value, false);
      if (v === null) { estadosRecusados++; return []; }
      return [{ ...u, value: v }];
    });
    if (estadosRecusados > 0) {
      toast.error(
        estadosRecusados === 1 ? "1 valor recusado na coluna Estado" : `${estadosRecusados} valores recusados na coluna Estado`,
        'A coluna Estado só aceita a UF, como "SE" ou "Sergipe", e não pode ficar vazia.',
      );
    }
    const updates = normalizadas.filter((u) => {
      const col = customCols.find((c) => c.key === u.key);
      return !(col?.tipo === "lista") || valorValidoNaLista(col.opcoes, u.value);
    });
    const recusadas = normalizadas.length - updates.length;
    if (recusadas > 0) {
      toast.error(
        recusadas === 1 ? "Valor fora da lista" : `${recusadas} valores fora da lista`,
        "Essa coluna só aceita as opções da lista suspensa — escolha uma delas.",
      );
    }
    if (updates.some((u) => soTracos(u.value) && exigidasSet.has(u.key))) avisarTraco();
    if (updates.length === 0) return;

    // Registra o lote no histórico (capturando os valores anteriores) para que
    // colar / limpar / recortar / mesclar possam ser desfeitos e refeitos.
    const before = new Map(contacts.map((c) => [c.id, c]));
    const anteriorDe = (id: string, key: string) => { const c = before.get(id); return c ? cellValue(c, key) : ""; };
    recordBatch(
      updates.map((u) => ({
        id: u.id,
        key: u.key,
        prev: (() => {
          const c = before.get(u.id);
          return c ? cellValue(c, u.key) : "";
        })(),
        next: u.value,
      }))
    );

    const nativeUpdates = updates.filter((u) => !customKeySet.has(u.key));
    const customUpdates = updates.filter((u) => customKeySet.has(u.key));

    if (nativeUpdates.length) {
      setContacts((prev) =>
        prev.map((contact) => {
          const contactUpdates = nativeUpdates.filter((update) => update.id === contact.id);
          if (contactUpdates.length === 0) return contact;

          return contactUpdates.reduce<Contact>(
            (next, update) => ({ ...next, [update.key]: update.value }),
            contact
          );
        })
      );
    }
    if (customUpdates.length) {
      setCustomValues((prev) => {
        const next = { ...prev };
        for (const u of customUpdates) {
          next[u.id] = { ...(next[u.id] || {}), [u.key]: u.value };
        }
        return next;
      });
    }
    broadcastRef.current(
      updates.map((u) => ({ id: u.id, key: u.key, value: u.value, custom: customKeySet.has(u.key) }))
    );

    markSaving();
    // Várias células (colar/limpar/mesclar): em LOTE, um bloco por vez. Antes saía um pedido por
    // linha, todos ao mesmo tempo, e uma colagem grande enchia a fila do servidor para todo mundo.
    const ehValidacao = (k: string) => customCols.find((c) => c.key === k)?.sistema === "validacao";
    if (updates.length >= MINIMO_LOTE && !updates.some((u) => ehValidacao(u.key))) {
      const r = await salvarLote(updates.map((u) => ({ id: u.id, key: u.key, valor: u.value })));
      if (!r.falhas.size) { markSaved(); return; }
      markSaveError();
      reverterFalhas(updates.filter((u) => r.falhas.has(chaveLote(u))).map((u) => ({ id: u.id, key: u.key, enviado: u.value, anterior: anteriorDe(u.id, u.key), custom: customKeySet.has(u.key) })));
      if (r.status === 401) toast.error("Sua sessão terminou: nada está sendo salvo.", "Recarregue a página e entre de novo.");
      else toast.error(`${r.falhas.size} ${r.falhas.size === 1 ? "célula não foi salva" : "células não foram salvas"}.`, r.erro || "As células voltaram ao valor anterior.");
      return;
    }
    try {
      // Agrupa por contato: 1 PATCH por linha com todos os campos fixos. Assim, quando um
      // colar completa a linha (preenche vários campos da régua de uma vez), o servidor
      // recalcula a conclusão sobre o estado final — sem corrida entre requisições.
      const byId = new Map<string, Record<string, string>>();
      for (const u of nativeUpdates) {
        const fields = byId.get(u.id) ?? {};
        fields[u.key] = u.value;
        byId.set(u.id, fields);
      }
      const results = await Promise.all([
        ...[...byId.entries()].map(([id, fields]) =>
          fetch(apiPath(`/api/contacts/${id}`), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(fields),
          })
        ),
        // Personalizadas: cada uma tem seu próprio endpoint/tabela — 1 POST por célula.
        ...customUpdates.map((u) =>
          fetch(apiPath(`/api/contacts/${u.id}/custom`), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ colKey: u.key, valor: u.value }),
          })
        ),
      ]);

      if (results.every((res) => res.ok)) {
        markSaved();
      } else {
        markSaveError();
        // Só volta o que falhou: cada PATCH é uma linha (campos fixos), cada POST uma célula.
        const ids = [...byId.keys()];
        const falhas: Falha[] = [];
        results.forEach((res, i) => {
          if (res.ok) return;
          if (i < ids.length) for (const u of nativeUpdates.filter((x) => x.id === ids[i])) falhas.push({ id: u.id, key: u.key, enviado: u.value, anterior: anteriorDe(u.id, u.key), custom: false });
          else { const u = customUpdates[i - ids.length]; falhas.push({ id: u.id, key: u.key, enviado: u.value, anterior: anteriorDe(u.id, u.key), custom: true }); }
        });
        reverterFalhas(falhas);
        avisarFalha(results.find((res) => !res.ok) ?? null);
      }
    } catch {
      markSaveError();
      reverterFalhas(updates.map((u) => ({ id: u.id, key: u.key, enviado: u.value, anterior: anteriorDe(u.id, u.key), custom: customKeySet.has(u.key) })));
      avisarFalha(null);
    }
  }

  // Mescla VISUAL (estilo Excel): o retângulo selecionado vira uma célula só, exibindo
  // o valor da âncora (canto superior esquerdo). Os valores das demais células cobertas
  // são limpos (o conteúdo único que fica é o da primeira). Tudo num passo de desfazer.
  async function mergeSelectedCells() {
    if (!selBounds || selectedCells.length < 2) return;
    const { startRow, endRow, startCol, endCol } = selBounds;
    const rowIds: string[] = [];
    for (let r = startRow; r <= endRow; r++) if (visible[r]) rowIds.push(visible[r].id);
    const colKeys: string[] = [];
    for (let c = startCol; c <= endCol; c++) if (unifiedKeys[c]) colKeys.push(unifiedKeys[c]);
    if (rowIds.length * colKeys.length < 2) return;

    const region: MergeRegion = { anchorId: rowIds[0], anchorKey: colKeys[0], rowIds, colKeys };
    const newCells = new Set(regionCells(region));
    // Remove mesclas antigas que toquem qualquer célula desta nova seleção.
    const prevMerges = merges;
    const nextMerges = [...merges.filter((m) => !regionCells(m).some((c) => newCells.has(c))), region];

    // Limpa o valor de todas as células cobertas, menos a âncora (que mantém o conteúdo).
    const before = new Map(contacts.map((c) => [c.id, c] as const));
    const edits: CellEdit[] = [];
    for (const id of rowIds) {
      for (const key of colKeys) {
        if (id === region.anchorId && key === region.anchorKey) continue;
        const contact = before.get(id);
        const prev = contact ? cellValue(contact, key) : "";
        if (prev !== "") edits.push({ id, key, prev, next: "" });
      }
    }

    saveMerges(nextMerges);
    setHistory((items) => [...items, { kind: "merge" as const, prevMerges, nextMerges, edits }].slice(-100));
    setRedoStack([]);
    if (edits.length) await applyBatch(edits, true);
    selectCell(startRow, startCol);
    focusGrid();
  }

  // Desmescla: remove as mesclas que tocam a seleção atual (não restaura valores
  // limpos — para isso, é só desfazer com Ctrl/Cmd+Z).
  function unmergeSelectedCells() {
    if (selectedCells.length === 0) return;
    const sel = new Set(selectedCells.map((c) => cellKey(c.contact.id, c.key)));
    const prevMerges = merges;
    const nextMerges = merges.filter((m) => !regionCells(m).some((c) => sel.has(c)));
    if (nextMerges.length === prevMerges.length) return;
    saveMerges(nextMerges);
    setHistory((items) => [...items, { kind: "merge" as const, prevMerges, nextMerges, edits: [] }].slice(-100));
    setRedoStack([]);
  }

  // Há alguma mescla tocando a seleção atual? (habilita "Desmesclar".)
  const selectionHasMerge = useMemo(() => {
    if (selectedCells.length === 0 || merges.length === 0) return false;
    const sel = new Set(selectedCells.map((c) => cellKey(c.contact.id, c.key)));
    return merges.some((m) => regionCells(m).some((c) => sel.has(c)));
  }, [selectedCells, merges]);

  async function clearSelectedCells() {
    if (selectedCells.length === 0) return;

    await persistCells(selectedCells.map((cell) => ({ id: cell.contact.id, key: cell.key, value: "" })));
    focusGrid();
  }

  // Monta o TSV (linhas \n, colunas \t) da seleção atual — usado por copiar e recortar.
  function buildSelectionTSV(): string {
    if (!selBounds) return "";
    const { startRow, endRow, startCol, endCol } = selBounds;
    const linhas: string[][] = [];
    for (let row = startRow; row <= endRow; row++) {
      const contact = visible[row];
      if (!contact) continue;
      const values: string[] = [];
      for (let col = startCol; col <= endCol; col++) {
        const key = unifiedKeys[col];
        values.push(key ? cellValue(contact, key) : "");
      }
      linhas.push(values);
    }
    // Células com quebra de linha vão entre aspas (como no Excel) — senão viram 2 linhas ao colar.
    return matrizParaTSV(linhas);
  }

  async function copySelectedCells() {
    if (selectedCells.length === 0 || !selBounds) return;
    await navigator.clipboard.writeText(buildSelectionTSV());
    setClip({
      mode: "copy",
      rect: { ...selBounds },
      cells: selectedCells.map((c) => ({ id: c.contact.id, key: c.key })),
    });
  }

  async function pasteGrid(
    row: number,
    col: number,
    text: string,
    transpose = false,
    fillRect?: { startRow: number; endRow: number; startCol: number; endCol: number } | null
  ) {
    let matrix = tsvParaMatriz(text);
    if (transpose) {
      const nRows = matrix.length;
      const nCols = matrix.reduce((m, r) => Math.max(m, r.length), 0);
      const t: string[][] = [];
      for (let cI = 0; cI < nCols; cI++) {
        const r: string[] = [];
        for (let rI = 0; rI < nRows; rI++) r.push(matrix[rI][cI] ?? "");
        t.push(r);
      }
      matrix = t;
    }
    const updates: Array<{ id: string; key: string; value: string }> = [];

    // Excel/Sheets: copiar UMA célula e colar sobre uma seleção MAIOR preenche toda a seleção.
    const single = matrix.length === 1 && matrix[0].length === 1;
    const spansRange = fillRect && (fillRect.endRow > fillRect.startRow || fillRect.endCol > fillRect.startCol);
    if (single && spansRange && fillRect) {
      const v = (matrix[0][0] ?? "").trim();
      for (let r = fillRect.startRow; r <= fillRect.endRow; r++) {
        const contact = visible[r];
        if (!contact) continue;
        for (let cI = fillRect.startCol; cI <= fillRect.endCol; cI++) {
          const key = unifiedKeys[cI];
          if (key) updates.push({ id: contact.id, key, value: v });
        }
      }
    } else {
      matrix.forEach((line, rowOffset) => {
        const contact = visible[row + rowOffset];
        if (!contact) return;
        line.forEach((value, colOffset) => {
          const key = unifiedKeys[col + colOffset];
          if (!key) return;
          updates.push({ id: contact.id, key, value: value.trim() });
        });
      });
    }

    await persistCells(updates);
    return updates;
  }

  // Teclado da grade quando NÃO está editando (navegação estilo planilha).
  function handleGridKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
  if (editingCell) return;

  const maxRow = visible.length - 1;
  const maxCol = unifiedCols.length - 1;
  if (maxRow < 0 || maxCol < 0) return;

  const isPrintable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
  const navKeys = [
    "ArrowDown",
    "ArrowUp",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
    "PageUp",
    "PageDown",
    "F2",
  ];

  if (!focusCell) {
    if (navKeys.includes(e.key) || isPrintable) {
      e.preventDefault();
      selectCell(0, 0);
      if (isPrintable) startEditing(0, 0, e.key);
    }
    return;
  }

  const { row, col } = focusCell;
  const selectTarget = (nextRow: number, nextCol: number, extend = e.shiftKey) => {
    selectCell(
      Math.max(0, Math.min(maxRow, nextRow)),
      Math.max(0, Math.min(maxCol, nextCol)),
      extend
    );
  };

  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key === "a") {
      e.preventDefault();
      selectAll();
      return;
    }
    if (key === "c") {
      if (selectedCount > 0) {
        e.preventDefault();
        copySelectedCells();
      }
      return;
    }
    if (key === "x") {
      if (selectedCount > 0) {
        e.preventDefault();
        cutSelectedCells();
      }
      return;
    }
    if (key === "v") return;
    // Ctrl/Cmd+Z, +Y e +B/+I são tratados no listener de janela (shortcutRef),
    // para funcionarem mesmo sem o foco estar na grade.
  }

  switch (e.key) {
    case "ArrowDown":
      e.preventDefault();
      selectTarget(row + 1, col);
      return;
    case "ArrowUp":
      e.preventDefault();
      selectTarget(row - 1, col);
      return;
    case "ArrowLeft":
      e.preventDefault();
      selectTarget(row, col - 1);
      return;
    case "ArrowRight":
      e.preventDefault();
      selectTarget(row, col + 1);
      return;
    case "Home":
      e.preventDefault();
      selectTarget(e.ctrlKey || e.metaKey ? 0 : row, 0);
      return;
    case "End":
      e.preventDefault();
      selectTarget(e.ctrlKey || e.metaKey ? maxRow : row, maxCol);
      return;
    case "PageUp":
      e.preventDefault();
      selectTarget(row - 20, col);
      return;
    case "PageDown":
      e.preventDefault();
      selectTarget(row + 20, col);
      return;
    case "Tab": {
      e.preventDefault();
      const nextCol = e.shiftKey ? col - 1 : col + 1;
      const nextRow = nextCol > maxCol ? row + 1 : nextCol < 0 ? row - 1 : row;
      const wrappedCol = nextCol > maxCol ? 0 : nextCol < 0 ? maxCol : nextCol;
      selectTarget(nextRow, wrappedCol, false);
      return;
    }
    case "Enter":
      e.preventDefault();
      selectTarget(e.shiftKey ? row - 1 : row + 1, col, false);
      return;
    case "F2":
      e.preventDefault();
      startEditing(row, col);
      return;
    case "Escape":
      e.preventDefault();
      setClip(null);
      setMenu(null);
      setPasteSpecialOpen(false);
      return;
    case "Backspace":
    case "Delete":
      if (selectedCount > 0) {
        e.preventDefault();
        clearSelectedCells();
      }
      return;
    default:
      break;
  }

  if (e.nativeEvent.isComposing || e.keyCode === 229 || e.key === "Dead" || e.key === "Process") return;
  if (isPrintable) {
    e.preventDefault();
    startEditing(row, col, e.key);
  }
}

  function handleGridCopy(e: React.ClipboardEvent<HTMLDivElement>) {
    if (editingCell || selectedCount === 0) return; // sem seleção: deixa a cópia nativa
    e.preventDefault();
    copySelectedCells();
  }

  function handleGridCut(e: React.ClipboardEvent<HTMLDivElement>) {
    if (editingCell || selectedCount === 0) return;
    e.preventDefault();
    cutSelectedCells();
  }

  function handleGridPaste(e: React.ClipboardEvent<HTMLDivElement>) {
    if (editingCell || !selBounds) return;
    const text = e.clipboardData.getData("text");
    if (!text) return;
    e.preventDefault();
    // Cola a partir do canto superior-esquerdo da seleção (igual à barra de ferramentas).
    pasteGrid(selBounds.startRow, selBounds.startCol, text, false, selBounds).then(afterPaste);
  }

  function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    // Base já tem dados → pergunta Substituir/Mesclar. Base vazia → importa direto.
    if (contacts.length > 0) {
      setPendingFile(file);
      return;
    }
    doImport(file, "merge");
  }

  async function doImport(file: File, mode: "merge" | "replace", replaceCols = false) {
    setPendingFile(null);
    setImporting(true);
    setUndoInfo(null);
    const loadingId = toast.loading(
      mode === "replace" ? "Substituindo planilha…" : "Importando planilha…",
      "Lendo e gravando os contatos.",
    );
    const fd = new FormData();
    fd.append("file", file);
    fd.append("mode", mode);
    if (mode === "replace") fd.append("replaceColumns", String(replaceCols));
    // Contexto da região (vem do card clicado, ?regiao= na URL): se a planilha não
    // tiver a coluna de região, os contatos importados usam essa como padrão — sem
    // isso, ficam com região em branco e somem da tela ao ver a base filtrada por região.
    if (regiao) fd.append("regiao", regiao);
    const res = await fetch(apiPath(`/api/bases/${baseId}/import`), { method: "POST", body: fd });
    setImporting(false);
    const data = await res.json();
    toast.dismiss(loadingId);
    if (res.ok) {
      const parts: string[] = [];
      if (data.imported) parts.push(`${data.imported} novo(s)`);
      if (data.completados) parts.push(`${data.completados} completado(s)`);
      if (data.substituidos) parts.push(`${data.substituidos} substituído(s)`);
      if (data.invalid) parts.push(`${data.invalid} com telefone inválido`);
      if (data.skippedNoChange) parts.push(`${data.skippedNoChange} sem mudança`);
      // Não é mais "perdido": colunas fora do padrão viram coluna personalizada
      // automaticamente (o dado é gravado, só não é um dos campos fixos).
      if (data.unknownColumns?.length) parts.push(`${data.unknownColumns.length} coluna(s) nova(s) adicionada(s)`);
      // Aviso (não bloqueia): colunas padrão que essa planilha não tem — ex.: uma
      // planilha de outro tipo de órgão, sem telefone. Os dados dela entraram normal,
      // só não teve essas colunas pra preencher.
      const aviso = data.missingStandardColumns?.length
        ? `Sem: ${data.missingStandardColumns.join(", ")}.`
        : undefined;
      const resumo = [parts.join(" · ") || "Nada a importar", aviso].filter(Boolean).join(" ");
      toast.success(mode === "replace" ? "Substituição concluída" : "Importação concluída", resumo);
      if (data.eventoId) setUndoInfo({ eventoId: data.eventoId, resumo });
      router.refresh();
      if (data.imported > 0 || data.completados > 0) {
        // Dispara verificação CRM em background; o card da base atualiza ao terminar
        const syncId = toast.loading("Verificando no HubSpot CRM…", "Buscando contatos com telefone incorreto.");
        fetch(apiPath("/api/crm/sync?force=1"), { method: "POST" })
          .then(() => toast.update(syncId, { type: "success", title: "CRM sincronizado!", description: "Dados do HubSpot atualizados." }))
          .catch(() => toast.update(syncId, { type: "error", title: "CRM indisponível", description: "Sincronização automática pendente." }))
          .finally(() => router.refresh());
      }
    } else {
      const details = data.missingColumns?.length
        ? `Faltando: ${data.missingColumns.join(", ")}${
            data.unknownColumns?.length ? `. Não reconhecidas: ${data.unknownColumns.join(", ")}` : ""
          }`
        : data.error || `Erro ${res.status}.`;
      toast.error("Falha na importação", details);
    }
  }

  async function desfazerImport() {
    if (!undoInfo) return;
    const loadingId = toast.loading("Desfazendo…");
    const res = await fetch(apiPath(`/api/bases/${baseId}/desfazer`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventoId: undoInfo.eventoId }),
    });
    const data = await res.json().catch(() => ({}));
    toast.dismiss(loadingId);
    if (res.ok) {
      toast.success("Ação desfeita.", "A planilha voltou ao estado anterior.");
      setUndoInfo(null);
      router.refresh();
    } else {
      toast.error("Não foi possível desfazer.", data.error || `Erro ${res.status}.`);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {undoInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <span>Importação concluída · {undoInfo.resumo}</span>
          <button
            onClick={desfazerImport}
            className="rounded-md border border-emerald-300 bg-white px-3 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
          >
            Desfazer
          </button>
        </div>
      )}

      {pendingFile && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-1 text-lg font-semibold text-slate-800">Substituir a planilha atual?</h2>
            <p className="mb-4 text-sm text-slate-500">
              Esta base já tem dados. Escolha como importar{" "}
              <strong className="text-slate-700">{pendingFile.name}</strong>:
            </p>
            <div className="space-y-2">
              <button
                onClick={() => doImport(pendingFile, "merge")}
                className="w-full rounded-lg border border-slate-200 p-3 text-left transition hover:border-indigo-300 hover:bg-indigo-50"
              >
                <div className="font-semibold text-slate-800">Não — mesclar (recomendado)</div>
                <div className="text-xs text-slate-500">
                  Mantém o que já existe, preenche só os campos vazios e adiciona os contatos novos. Não duplica.
                </div>
              </button>
              <button
                onClick={() => doImport(pendingFile, "replace", replaceColumns)}
                className="w-full rounded-lg border border-slate-200 p-3 text-left transition hover:border-rose-300 hover:bg-rose-50"
              >
                <div className="font-semibold text-slate-800">Sim — substituir tudo</div>
                <div className="text-xs text-slate-500">
                  Troca todos os contatos pela nova planilha. É reversível (dá pra desfazer).
                </div>
              </button>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={replaceColumns}
                  onChange={(e) => setReplaceColumns(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-400"
                />
                <span>
                  <span className="font-medium text-slate-700">Substituir também os nomes das colunas</span> — o cabeçalho
                  passa a mostrar os nomes da planilha importada. Desmarcado, mantém os nomes de coluna atuais (troca só as linhas).
                </span>
              </label>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setPendingFile(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1) Barra de funcionalidades da planilha (estilo Google Sheets) */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white px-2 py-1.5 shadow-sm">
        {/* Voltar (só a seta) + contadores da ABA ATUAL (Todas ou uma UF) — reativos.
            Ficam na mesma linha da barra para a planilha ganhar espaço na vertical. */}
        {backHref && (
          <Link
            href={backHref}
            title="Voltar"
            aria-label="Voltar"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-600"
          >
            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 12H5m0 0 6-6m-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        )}
        <span title="Concluídos" className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            <path d="m5 13 4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {headerCounts.concluidos.toLocaleString("pt-BR")}
        </span>
        <button
          type="button"
          onClick={irParaPendente}
          title="A preencher — clique para ir à próxima célula que falta"
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 transition hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          {headerCounts.aPreencher.toLocaleString("pt-BR")}
        </button>
        {validacaoCounts && (
          <span title="Validados (Sim · Não · a validar) nesta página" className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-slate-50 px-2.5 py-1 text-xs font-medium ring-1 ring-slate-200">
            <span className="text-slate-500">Validados</span>
            <span className="text-emerald-700">{validacaoCounts.sim.toLocaleString("pt-BR")} Sim</span>
            <span className="text-red-600">{validacaoCounts.nao.toLocaleString("pt-BR")} Não</span>
            <span className="text-slate-500">{validacaoCounts.aValidar.toLocaleString("pt-BR")} a validar</span>
          </span>
        )}
        <div className="mx-1 h-6 w-px shrink-0 bg-slate-200" />

        {/* Buscar na planilha: só o ícone; abre um campo em dropdown ao clicar */}
        <button
          type="button"
          aria-label="Buscar na planilha"
          title="Buscar na planilha"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setSearchPos({ x: r.left, y: r.bottom + 6 });
            setSearchOpen((v) => !v);
          }}
          className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-md transition ${
            searchOpen || search ? "bg-indigo-50 text-indigo-600" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" strokeLinecap="round" /></svg>
          {search && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-indigo-500" />}
        </button>
        {searchOpen && (
          <>
            <div className="fixed inset-0 z-[70]" onMouseDown={() => setSearchOpen(false)} />
            <div
              className="fixed z-[71] flex w-72 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-xl"
              style={{ left: Math.min(searchPos.x, window.innerWidth - 300), top: searchPos.y }}
            >
              <svg className="h-4 w-4 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" strokeLinecap="round" /></svg>
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => (e.key === "Escape" || e.key === "Enter") && setSearchOpen(false)}
                placeholder="Buscar na planilha"
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
              />
              {search && (
                <button type="button" onClick={() => setSearch("")} aria-label="Limpar busca" className="text-slate-400 hover:text-slate-600">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" /></svg>
                </button>
              )}
            </div>
          </>
        )}

        {/* Filtro de escrita: hífen e escrita suspeita (só mostra e destaca; quem corrige é a pessoa) */}
        <button
          type="button"
          aria-label="Filtro de escrita"
          title="Filtro de escrita: hífen e escrita suspeita"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setEscritaPos({ x: r.left, y: r.bottom + 6 });
            setEscritaOpen((v) => !v);
          }}
          className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-md text-[13px] font-semibold transition ${
            escritaOpen || filtroEscrita !== "todas" ? "bg-indigo-50 text-indigo-600" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Aa
          {filtroEscrita !== "todas" && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-indigo-500" />}
        </button>
        {escritaOpen && (
          <>
            <div className="fixed inset-0 z-[70]" onMouseDown={() => setEscritaOpen(false)} />
            <div
              className="fixed z-[71] w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
              style={{ left: Math.min(escritaPos.x, window.innerWidth - 270), top: escritaPos.y }}
            >
              <div className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Filtro de escrita</div>
              {(
                [
                  ["todas", "Todas as linhas"],
                  ["traco", "Com hífen (não conta)"],
                  ["grafia", "Com escrita suspeita"],
                  ["caixa", ROTULO_MOTIVO.caixa],
                  ["espaco", ROTULO_MOTIVO.espaco],
                  ["acento", ROTULO_MOTIVO.acento],
                  ["semsentido", ROTULO_MOTIVO.semsentido],
                ] as const
              ).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => {
                    setFiltroEscrita(valor);
                    setEscritaOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${
                    filtroEscrita === valor ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-700 hover:bg-slate-100"
                  } ${valor === "caixa" ? "mt-1 border-t border-slate-100 pt-2" : ""}`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${filtroEscrita === valor ? "bg-indigo-500" : "bg-slate-200"}`} />
                  {rotulo}
                </button>
              ))}
              <p className="px-2 pb-1 pt-2 text-[11px] leading-snug text-slate-400">
                Só mostra e destaca em roxo. Nada é alterado. Hífen aparece em laranja e não conclui a linha.
              </p>
            </div>
          </>
        )}

        <ToolDivider />

        {/* Desfazer / Refazer */}
        <ToolBtn title="Desfazer" onClick={undo} disabled={history.length === 0}>
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 7 4 12l5 5" strokeLinecap="round" strokeLinejoin="round" /><path d="M4 12h11a5 5 0 0 1 0 10h-1" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </ToolBtn>
        <ToolBtn title="Refazer" onClick={redo} disabled={redoStack.length === 0}>
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m15 7 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /><path d="M20 12H9a5 5 0 0 0 0 10h1" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </ToolBtn>

        <ToolDivider />

        {/* Mesclar / Desmesclar células (recortar/copiar/colar/excluir ficam no menu do botão direito) */}
        <ToolBtn title="Mesclar células" onClick={mergeSelectedCells} disabled={selectedCount < 2}>
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M9 5v14M15 5v14M3 12h6m6 0h6" /><path d="m10.5 10 2 2-2 2M13.5 10l-2 2 2 2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </ToolBtn>
        <ToolBtn title="Desmesclar células" onClick={unmergeSelectedCells} disabled={!selectionHasMerge}>
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 12h18M12 5v14" /></svg>
        </ToolBtn>

        <ToolDivider />

        {/* Formatação: negrito / itálico / tachado */}
        <Tooltip label="Negrito">
          <button
            type="button"
            aria-label="Negrito"
            onClick={toggleBold}
            disabled={selectedCount === 0}
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-md text-sm font-bold transition hover:bg-slate-100 disabled:opacity-40 ${selectionAllHave((f) => !!f.b) ? "bg-indigo-50 text-indigo-700" : "text-slate-700"}`}
          >
            B
          </button>
        </Tooltip>
        <Tooltip label="Itálico">
          <button
            type="button"
            aria-label="Itálico"
            onClick={toggleItalic}
            disabled={selectedCount === 0}
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-md text-sm italic transition hover:bg-slate-100 disabled:opacity-40 ${selectionAllHave((f) => !!f.i) ? "bg-indigo-50 text-indigo-700" : "text-slate-700"}`}
          >
            I
          </button>
        </Tooltip>
        <Tooltip label="Tachado">
          <button
            type="button"
            aria-label="Tachado"
            onClick={toggleStrike}
            disabled={selectedCount === 0}
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-md text-sm line-through transition hover:bg-slate-100 disabled:opacity-40 ${selectionAllHave((f) => !!f.s) ? "bg-indigo-50 text-indigo-700" : "text-slate-700"}`}
          >
            S
          </button>
        </Tooltip>

        {/* Cor do texto */}
        <Tooltip label="Cor do texto">
          <label
            aria-label="Cor do texto"
            className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-md transition hover:bg-slate-100 ${selectedCount === 0 ? "pointer-events-none opacity-40" : "cursor-pointer"}`}
          >
            <span className="text-sm font-bold leading-none text-slate-700">A</span>
            <span className="absolute bottom-1 h-1 w-4 rounded bg-slate-800" />
            <input type="color" onChange={(e) => setTextColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
        </Tooltip>

        {/* Cor de preenchimento */}
        <Tooltip label="Cor de preenchimento">
          <label
            aria-label="Cor de preenchimento"
            className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-md transition hover:bg-slate-100 ${selectedCount === 0 ? "pointer-events-none opacity-40" : "cursor-pointer"}`}
          >
            <svg className="h-[18px] w-[18px] text-slate-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 3 9 9-7 7a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L9 3Z" strokeLinejoin="round" /><path d="M20 16s2 2.5 2 4a2 2 0 0 1-4 0c0-1.5 2-4 2-4Z" /></svg>
            <input type="color" onChange={(e) => setFillColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
        </Tooltip>

        <ToolDivider />

        {/* Alinhamento: um botão com dropdown (mostra o alinhamento atual da seleção) */}
        {(() => {
          const ALINHAMENTOS = [
            { v: "left", nome: "Esquerda", d: "M4 6h16M4 12h10M4 18h13" },
            { v: "center", nome: "Centro", d: "M4 6h16M7 12h10M5 18h14" },
            { v: "right", nome: "Direita", d: "M4 6h16M10 12h10M7 18h13" },
          ] as const;
          const atual = ALINHAMENTOS.find((a) => selectionAllHave((f) => (f.align || "left") === a.v)) ?? ALINHAMENTOS[0];
          return (
            <>
              <Tooltip label="Alinhamento">
                <button
                  type="button"
                  aria-label="Alinhamento"
                  disabled={selectedCount === 0}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setAlignPos({ x: r.left, y: r.bottom + 6 });
                    setAlignOpen((v) => !v);
                  }}
                  className={`flex h-9 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 ${alignOpen ? "bg-slate-100" : ""}`}
                >
                  <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d={atual.d} strokeLinecap="round" /></svg>
                  <svg className="h-3 w-3 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
              </Tooltip>
              {alignOpen && (
                <>
                  <div className="fixed inset-0 z-[70]" onMouseDown={() => setAlignOpen(false)} />
                  <div
                    className="fixed z-[71] w-40 rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
                    style={{ left: Math.min(alignPos.x, window.innerWidth - 170), top: alignPos.y }}
                  >
                    {ALINHAMENTOS.map((a) => (
                      <button
                        key={a.v}
                        type="button"
                        onClick={() => {
                          setAlign(a.v);
                          setAlignOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 ${atual.v === a.v ? "font-medium text-indigo-700" : "text-slate-700"}`}
                      >
                        <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d={a.d} strokeLinecap="round" /></svg>
                        {a.nome}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          );
        })()}

        <ToolDivider />

        {/* Mostrar colunas ocultas (aparece só quando há colunas ocultas) */}
        {hiddenColumns.size > deletedColumns.size && (
          <button
            type="button"
            onClick={showAllColumns}
            title="Mostrar colunas ocultas"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100"
          >
            <svg className="h-[16px] w-[16px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2.5 12C3.5 9.5 7 5 12 5s8.5 4.5 9.5 7c-1 2.5-4.5 7-9.5 7s-8.5-4.5-9.5-7Z" strokeLinejoin="round" /><circle cx="12" cy="12" r="3" /></svg>
            Mostrar {hiddenColumns.size - deletedColumns.size} oculta{hiddenColumns.size - deletedColumns.size > 1 ? "s" : ""}
          </button>
        )}

        {/* Exibição: um só botão com painel (Cores automáticas, Densidade das linhas e Zoom) */}
        <Tooltip label="Exibição: cores, densidade e zoom">
          <button
            type="button"
            aria-label="Exibição"
            aria-expanded={visaoOpen}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setVisaoPos({ x: r.left, y: r.bottom + 6 });
              setVisaoOpen((v) => !v);
            }}
            className={`flex h-9 shrink-0 items-center gap-1 rounded-md px-2 text-slate-700 transition hover:bg-slate-100 ${visaoOpen ? "bg-slate-100" : ""}`}
          >
            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 7h9M17 7h3M4 17h3M11 17h9" strokeLinecap="round" />
              <circle cx="15" cy="7" r="2" />
              <circle cx="9" cy="17" r="2" />
            </svg>
            <span className="hidden text-sm font-medium xl:inline">Exibição</span>
            <svg className="h-3 w-3 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </Tooltip>
        {visaoOpen && (
          <>
            <div className="fixed inset-0 z-[70]" onMouseDown={() => setVisaoOpen(false)} />
            <div
              className="fixed z-[71] w-72 space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
              style={{ left: Math.max(8, Math.min(visaoPos.x, window.innerWidth - 300)), top: visaoPos.y }}
            >
              {/* Cores automáticas */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-800">Cores automáticas</div>
                  <p className="mt-0.5 text-xs leading-snug text-slate-500">
                    <span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-300 align-middle" />faltam 1–2 células ·{" "}
                    <span className="mr-1 inline-block h-2 w-2 rounded-full bg-green-400 align-middle" />linha completa
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={coresAuto}
                  aria-label="Cores automáticas"
                  onClick={() => changeCores(!coresAuto)}
                  className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${coresAuto ? "bg-indigo-600" : "bg-slate-300"}`}
                >
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${coresAuto ? "left-[18px]" : "left-0.5"}`} />
                </button>
              </div>

              {/* Densidade das linhas */}
              <div>
                <div className="mb-1.5 text-sm font-medium text-slate-800">Densidade das linhas</div>
                <div className="inline-flex w-full rounded-lg border border-slate-200 bg-white p-0.5">
                  {([["compacta", "Compacta"], ["normal", "Normal"], ["ampla", "Ampla"]] as const).map(([v, t]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => changeDensity(v)}
                      className={`flex-1 rounded-md px-2 py-1.5 text-sm font-medium transition ${density === v ? "bg-indigo-600 text-white" : "text-slate-500 hover:text-slate-800"}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Zoom */}
              <div>
                <div className="mb-1.5 text-sm font-medium text-slate-800">Zoom da planilha</div>
                <select
                  value={zoom}
                  onChange={(e) => changeZoom(Number(e.target.value))}
                  aria-label="Zoom da planilha"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 outline-none focus:border-indigo-400"
                >
                  <option value={0.5}>50%</option>
                  <option value={0.6}>60%</option>
                  <option value={0.7}>70% (padrão)</option>
                  <option value={0.85}>85%</option>
                  <option value={1}>100%</option>
                  <option value={1.2}>120%</option>
                </select>
              </div>
            </div>
          </>
        )}

        <ToolDivider />

        {/* Σ contador da seleção */}
        <span className="flex shrink-0 items-center gap-1.5 px-2 text-sm text-slate-500">
          <svg className="h-[18px] w-[18px] text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M18 5H7l6 7-6 7h11" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {selectedCount > 0 ? `${selectedCount} célula(s)` : `${visible.length} linha(s)`}
        </span>

        {/* Histórico · Importar · Exportar — ações destacadas à direita */}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {/* Quem está com a planilha aberta (tempo real) — à esquerda do histórico */}
          {peers.length > 0 && (
            <div className="mr-1 flex items-center -space-x-1.5">
              {peers.slice(0, 5).map((p) => (
                <span
                  key={p.id}
                  title={p.nome + (p.id === me.id ? " (você)" : "")}
                  className="grid h-7 w-7 place-items-center rounded-full border-2 border-white text-xs font-semibold text-white shadow-sm"
                  style={{ backgroundColor: p.cor }}
                >
                  {p.inicial}
                </span>
              ))}
              {peers.length > 5 && (
                <span className="grid h-7 w-7 place-items-center rounded-full border-2 border-white bg-slate-400 text-xs font-semibold text-white">
                  +{peers.length - 5}
                </span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => setHistoricoOpen(true)}
            onMouseEnter={(e) => showTip(e, "Histórico de alterações")}
            onMouseLeave={() => setTip(null)}
            aria-label="Histórico de alterações"
            className="grid h-9 w-9 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M3 12a9 9 0 1 0 3-6.7" strokeLinecap="round" />
              <path d="M3 4v5h5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {canEditHeaders && (
            <button
              type="button"
              role="switch"
              aria-checked={validar}
              onClick={alternarValidacao}
              disabled={alternandoValidar}
              onMouseEnter={(e) => showTip(e, validar ? "Validação ligada — clique para desligar" : "Validar esta planilha (cria a coluna Validado)")}
              onMouseLeave={() => setTip(null)}
              className="flex h-9 items-center gap-2 rounded-md bg-slate-200 px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-300 disabled:opacity-60"
            >
              <span className={`relative h-4 w-7 rounded-full transition-colors ${validar ? "bg-emerald-500" : "bg-slate-400"}`}>
                <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${validar ? "left-3.5" : "left-0.5"}`} />
              </span>
              Validar
            </button>
          )}
          {canImport && (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={importing}
              onMouseEnter={(e) => showTip(e, "Importar planilha (CSV/Excel)")}
              onMouseLeave={() => setTip(null)}
              aria-label="Importar"
              className="grid h-9 w-9 place-items-center rounded-md bg-slate-200 text-slate-700 transition hover:bg-slate-300 disabled:opacity-60"
            >
              <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 15V3m0 0-4 4m4-4 4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          )}
          {canExport && (
            <button
              type="button"
              onClick={() => {
                // Abre o popup com TODAS as colunas da planilha marcadas.
                setExportSel(new Set([...unifiedCols.map((c) => c.key), "__situacao__"]));
                setExportOpen(true);
              }}
              onMouseEnter={(e) =>
                showTip(
                  e,
                  tab === ALL
                    ? "Exportar planilha (CSV)"
                    : `Exportar ${tab === NO_UF ? "linhas sem UF" : ufSigla(tab)} (CSV)`
                )
              }
              onMouseLeave={() => setTip(null)}
              aria-label="Exportar"
              className="grid h-9 w-9 place-items-center rounded-md bg-slate-200 text-slate-700 transition hover:bg-slate-300"
            >
              <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          )}
          {canImport && (
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleImport}
              className="hidden"
            />
          )}
        </div>
      </div>

      {caixaColar && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/30 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setCaixaColar(null); }}>
          <form
            role="dialog" aria-modal="true" aria-label="Colar na planilha"
            className="w-[min(440px,100%)] rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
            onSubmit={async (e) => { e.preventDefault(); const t = (e.currentTarget.elements.namedItem("t") as HTMLTextAreaElement).value; const c = caixaColar; setCaixaColar(null); if (t) await afterPaste(await pasteGrid(c.row, c.col, t, c.transpose, c.rect)); }}
          >
            <h2 className="text-base font-semibold text-slate-800">Colar na planilha</h2>
            <p className="mb-3 mt-1 text-sm text-slate-500">Clique com o botão direito na caixa e escolha Colar (ou Ctrl+V). Vai a partir da célula selecionada.</p>
            <textarea
              name="t" autoFocus rows={4}
              onPaste={async (e) => { const t = e.clipboardData.getData("text/plain"); if (!t) return; e.preventDefault(); const c = caixaColar; setCaixaColar(null); await afterPaste(await pasteGrid(c.row, c.col, t, c.transpose, c.rect)); }}
              className="w-full rounded-lg border border-slate-200 p-2.5 font-mono text-xs text-slate-700 outline-none focus:border-slate-400"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setCaixaColar(null)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-600">Cancelar</button>
              <button type="submit" className="rounded-lg bg-slate-800 px-3.5 py-2 text-sm font-semibold text-white">Colar na planilha</button>
            </div>
          </form>
        </div>
      )}

      {historicoOpen && (
        <HistoricoModal
          baseId={baseId}
          onClose={() => setHistoricoOpen(false)}
          onReverted={(contactId, data) =>
            setContacts((prev) => prev.map((c) => (c.id === contactId ? { ...c, ...(data as Partial<Contact>) } : c)))
          }
        />
      )}

      {/* 4) Tabela editável */}
      <div
        ref={gridRef}
        tabIndex={0}
        onKeyDown={handleGridKeyDown}
        onCopy={handleGridCopy}
        onCut={handleGridCut}
        onPaste={handleGridPaste}
        onMouseUp={() => setIsDragging(false)}
        className="min-h-0 flex-1 overflow-auto rounded-2xl bg-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-300"
      >
        <table
          style={{ zoom }}
          className="text-sm [&_td]:border-b [&_td]:border-r [&_td]:border-slate-300 [&_th]:border-b [&_th]:border-r [&_th]:border-slate-300"
        >
          <thead className="sticky top-0 z-30">
            {/* Letras das colunas (A, B, C…) — estilo planilha */}
            <tr className="border-b border-slate-200 bg-slate-100 text-center text-[11px] font-semibold text-slate-500">
              <th
                onClick={selectAll}
                title="Selecionar tudo"
                className="sticky left-0 z-30 w-12 min-w-[3rem] cursor-pointer bg-emerald-700 px-1 py-1 hover:bg-emerald-800"
              >
                <span className="inline-block h-0 w-0 border-l-[6px] border-t-[6px] border-l-transparent border-t-white/70 align-middle" />
              </th>
              {unifiedCols.map((item) => {
                const uidx = unifiedIndexOf.get(item.key) ?? 0;
                const activeCol = !!selBounds && uidx >= selBounds.startCol && uidx <= selBounds.endCol;
                if (item.kind === "custom") {
                  const col = item.col;
                  return (
                    <th
                      key={col.key}
                      draggable
                      onDragStart={(e) => {
                        dragColKeyRef.current = col.key;
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleColumnDrop(col.key);
                      }}
                      onClick={(e) => selectColumn(uidx, e.shiftKey)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setMenu({ type: "customcolumn", x: e.clientX, y: e.clientY, colKey: col.key });
                      }}
                      title={`Selecionar coluna ${colLetter(uidx)} · arraste para reordenar`}
                      className={`relative cursor-grab px-1 py-1 text-center active:cursor-grabbing ${
                        activeCol ? "bg-emerald-300 text-emerald-900" : "bg-emerald-700 text-white hover:bg-emerald-800"
                      }`}
                      style={{ width: colW(col), minWidth: colW(col) }}
                    >
                      {colLetter(uidx)}
                      <span
                        onMouseDown={(e) => startColResize(e, col)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          autoFitColumn(col);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        title="Arraste para redimensionar · duplo-clique para ajustar"
                        className="absolute right-0 top-0 z-20 h-full w-1.5 cursor-col-resize hover:bg-white/50"
                      />
                    </th>
                  );
                }
                const col = item.field;
                const i = item.nativeIndex;
                return (
                  <th
                    key={col.key}
                    draggable
                    onDragStart={(e) => {
                      dragColKeyRef.current = col.key;
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleColumnDrop(col.key);
                    }}
                    onClick={(e) => selectColumn(uidx, e.shiftKey)}
                    onContextMenu={(e) => openColumnContextMenu(e, uidx)}
                    title={`Selecionar coluna ${colLetter(uidx)} · arraste para reordenar`}
                    className={`relative cursor-grab px-1 py-1 active:cursor-grabbing ${
                      activeCol ? "bg-emerald-300 text-emerald-900" : "bg-emerald-700 text-white hover:bg-emerald-800"
                    } ${frozen && i === 0 ? "sticky z-20" : ""}`}
                    style={{ width: colW(col), minWidth: colW(col), ...(frozen && i === 0 ? { left: 48 } : {}) }}
                  >
                    {colLetter(uidx)}
                    <span
                      onMouseDown={(e) => startColResize(e, col)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        autoFitColumn(col);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      title="Arraste para redimensionar · duplo-clique para ajustar"
                      className="absolute right-0 top-0 z-20 h-full w-1.5 cursor-col-resize hover:bg-white/50"
                    />
                  </th>
                );
              })}
              {canEditHeaders && (
                <th className="bg-emerald-700 px-1 py-1">
                  <button
                    onClick={addCustomCol}
                    title="Adicionar coluna personalizada"
                    className="grid h-5 w-6 place-items-center rounded bg-white/15 text-white hover:bg-white/25"
                  >
                    +
                  </button>
                </th>
              )}
            </tr>
            {/* Rótulos das colunas */}
            <tr className="border-b border-slate-200 bg-slate-200 text-left text-xs uppercase text-slate-600">
              <th className="sticky left-0 z-30 w-12 min-w-[3rem] bg-emerald-700 px-1 py-3 font-semibold text-white shadow-[inset_0_-5px_4px_-5px_rgba(15,23,42,0.13)]" />
              {unifiedCols.map((item) => {
                const uidx = unifiedIndexOf.get(item.key) ?? 0;
                const activeCol = !!selBounds && uidx >= selBounds.startCol && uidx <= selBounds.endCol;
                if (item.kind === "custom") {
                  const col = item.col;
                  const isEditingHeader = editingHeaderKey === col.key;
                  return (
                    <th
                      key={col.key}
                      className={`relative px-2 py-2 font-medium shadow-[inset_0_-5px_4px_-5px_rgba(15,23,42,0.13)] ${
                        activeCol ? "bg-indigo-100" : "bg-slate-200"
                      }`}
                      style={{ minWidth: colW(col) }}
                    >
                      {canEditHeaders && isEditingHeader ? (
                        <input
                          autoFocus
                          defaultValue={col.label}
                          title="Editar cabeçalho"
                          aria-label={`Editar cabeçalho ${col.label}`}
                          onFocus={(e) => e.currentTarget.select()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => {
                            renameCustomCol(col.key, e.currentTarget.value);
                            setEditingHeaderKey(null);
                          }}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              e.currentTarget.value = col.label;
                              e.currentTarget.blur();
                            }
                          }}
                          className="w-full rounded border border-indigo-300 bg-white px-1 py-1 text-sm font-bold uppercase text-slate-700 outline-none ring-2 ring-indigo-100"
                        />
                      ) : (
                        <div
                          onClick={(e) => selectColumn(uidx, e.shiftKey)}
                          onDoubleClick={() => canEditHeaders && customCols.find((c) => c.key === col.key)?.sistema !== "validacao" && setEditingHeaderKey(col.key)}
                          title={col.label}
                          className="block w-full cursor-pointer select-none truncate py-1 pl-1 pr-7 text-sm font-bold uppercase text-slate-600"
                        >
                          {item.col.tipo === "lista" && (
                            <svg className="mr-1 inline h-3.5 w-3.5 -translate-y-px text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-label="Lista suspensa"><path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                          )}
                          {col.label}
                        </div>
                      )}
                      {renderFilterIcon(col.key, col.label)}
                    </th>
                  );
                }
                const col = item.field;
                const i = item.nativeIndex;
                const label = headerLabelFor(col.key, col.label);
                const isEditingHeader = editingHeaderKey === col.key;
                return (
                  <th
                    key={col.key}
                    className={`relative px-2 py-2 font-medium shadow-[inset_0_-5px_4px_-5px_rgba(15,23,42,0.13)] ${
                      activeCol ? "bg-indigo-100" : "bg-slate-200"
                    } ${frozen && i === 0 ? "sticky z-20" : ""}`}
                    style={{ minWidth: colW(col), ...(frozen && i === 0 ? { left: 48 } : {}) }}
                  >
                    {canEditHeaders && isEditingHeader ? (
                      <input
                        autoFocus
                        defaultValue={label}
                        title="Editar cabeçalho"
                        aria-label={`Editar cabeçalho ${label}`}
                        onFocus={(e) => e.currentTarget.select()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onBlur={(e) => {
                          saveHeaderLabel(col.key, col.label, e.currentTarget.value);
                          setEditingHeaderKey(null);
                        }}
                        onKeyDown={(e) => {
                          e.stopPropagation(); // não deixa a tecla vazar pro handler da grade (senão "pula" pra outra célula)
                          if (e.key === "Enter") {
                            e.preventDefault();
                            e.currentTarget.blur();
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            e.currentTarget.value = label;
                            e.currentTarget.blur();
                          }
                        }}
                        className="w-full rounded border border-indigo-300 bg-white px-1 py-1 text-sm font-bold uppercase text-slate-700 outline-none ring-2 ring-indigo-100"
                      />
                    ) : (
                      <div
                        onClick={(e) => selectColumn(uidx, e.shiftKey)}
                        onDoubleClick={() => canEditHeaders && customCols.find((c) => c.key === col.key)?.sistema !== "validacao" && setEditingHeaderKey(col.key)}
                        title={label}
                        className="block w-full cursor-pointer select-none truncate py-1 pl-1 pr-7 text-sm font-bold uppercase text-slate-600"
                      >
                        {label}
                      </div>
                    )}
                    {renderFilterIcon(col.key, label)}
                  </th>
                );
              })}
              {canEditHeaders && <th className="bg-slate-200 px-2" />}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={unifiedCols.length + 1} className="px-3 py-10 text-center text-slate-400">
                  {contacts.length === 0
                    ? "Nenhum contato. Importe uma planilha ou adicione manualmente."
                    : "Nenhum contato neste estado."}
                </td>
              </tr>
            ) : (
              visible.map((c, rowIndex) => {
                const rowActive = !!selBounds && rowIndex >= selBounds.startRow && rowIndex <= selBounds.endRow;
                return (
                <tr key={c.id} className={rowIndex % 2 === 1 ? "bg-sky-50/70" : "bg-white"}>
                  {/* Número da linha (clique seleciona a linha inteira) */}
                  <td
                    draggable
                    onDragStart={(e) => {
                      dragRowIdRef.current = c.id;
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleRowDrop(c.id);
                    }}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectRow(rowIndex, e.shiftKey);
                    }}
                    onContextMenu={(e) => openRowContextMenu(e, rowIndex)}
                    title="Selecionar linha inteira · arraste para reordenar"
                    className={`sticky left-0 z-10 w-12 min-w-[3rem] cursor-grab select-none border-r border-slate-300 px-1 text-center text-xs active:cursor-grabbing ${padY} ${
                      rowActive
                        ? "bg-emerald-300 font-semibold text-emerald-900"
                        : "bg-emerald-700 text-white hover:bg-emerald-800"
                    }`}
                  >
                    {rowIndex + 1}
                  </td>
                  {unifiedCols.map((item) => {
                    const col = item.kind === "custom" ? item.col : item.field;
                    const colIndex = unifiedIndexOf.get(col.key) ?? 0;
                    // Mescla: célula coberta (não-âncora) não é desenhada; a âncora ganha span.
                    if (mergeLayout.skip.has(`${rowIndex}:${colIndex}`)) return null;
                    const span = mergeLayout.spanAt.get(`${rowIndex}:${colIndex}`);
                    const f = fmtOf(c.id, col.key);
                    const selectedCell = isSelected(rowIndex, colIndex);
                    const isActiveCell = focusCell?.row === rowIndex && focusCell?.col === colIndex;
                    const editing = editingCell?.row === rowIndex && editingCell?.col === colIndex;
                    const value = cellValue(c, col.key);
                    // Células especiais da régua: só hífen (laranja) e "Não possui"; escrita suspeita (roxo, com o filtro).
                    const naRegua = exigidasSet.has(col.key);
                    const espCls = coresAuto && naRegua ? classeEspecial(value) : null;
                    const motivosCel = naRegua && filtroEscrita !== "todas" && filtroEscrita !== "traco" ? suspeitasEscrita(value) : [];
                    const roxo = motivosCel.length > 0 && (filtroEscrita === "grafia" || motivosCel.includes(filtroEscrita as MotivoEscrita));
                    const corEsp = espCls === "traco" ? "traco" : roxo ? "grafia" : espCls === "naopossui" ? "nao" : null;
                    // Coluna do tipo lista suspensa (só custom): célula escolhe UMA opção colorida.
                    const listaCol = item.kind === "custom" && item.col.tipo === "lista" ? item.col : null;
                    // Marca-d'água de copiar/recortar (tracejado nas bordas do retângulo).
                    const inClip =
                      !!clip &&
                      rowIndex >= clip.rect.startRow && rowIndex <= clip.rect.endRow &&
                      colIndex >= clip.rect.startCol && colIndex <= clip.rect.endCol;
                    const ant = "1.5px dashed #4f46e5";
                    const clipStyle = inClip && clip
                      ? {
                          ...(rowIndex === clip.rect.startRow ? { borderTop: ant } : {}),
                          ...(rowIndex === clip.rect.endRow ? { borderBottom: ant } : {}),
                          ...(colIndex === clip.rect.startCol ? { borderLeft: ant } : {}),
                          ...(colIndex === clip.rect.endCol ? { borderRight: ant } : {}),
                        }
                      : {};
                    return (
                    <td
                      key={col.key}
                      data-cell={`${rowIndex}:${colIndex}`}
                      data-pintada={f.bg ? "" : undefined}
                      title={
                        espCls === "traco"
                          ? `Só hífen não conta como preenchido. Se a informação não existe, escreva "${NAO_POSSUI}".`
                          : roxo
                            ? motivosCel.map((m) => ROTULO_MOTIVO[m]).join(" · ")
                            : undefined
                      }
                      rowSpan={span?.rowSpan}
                      colSpan={span?.colSpan}
                      className={`relative px-1 ${padY} ${span ? "align-top" : ""} ${
                        selectedCell
                          ? isActiveCell
                            ? "bg-indigo-50 ring-[3px] ring-inset ring-indigo-500"
                            : "bg-indigo-50 ring-1 ring-inset ring-indigo-300"
                          : ""
                      } ${frozen && colIndex === 0 ? "sticky z-10" : ""}`}
                      style={{
                        ...(frozen && colIndex === 0 ? { left: 48 } : {}),
                        ...(frozen && colIndex === 0 && !selectedCell && !f.bg ? { backgroundColor: "var(--card)" } : {}),
                        // Cor automática (verde/amarelo): perde para seleção e para cor aplicada à mão.
                        ...(coresAuto && !selectedCell && !f.bg && corDaCelula(estadoPorLinha[rowIndex], col.key)
                          ? {
                              backgroundColor: corDaCelula(estadoPorLinha[rowIndex], col.key)!,
                              color: estadoPorLinha[rowIndex]?.tipo === "completa" ? "var(--cel-ok-txt)" : "var(--cel-falta-txt)",
                            }
                          : {}),
                        // Hífen (laranja) > escrita suspeita (roxo) > "Não possui": perdem só para seleção e cor à mão.
                        ...(corEsp && !selectedCell && !f.bg
                          ? {
                              backgroundColor: corEsp === "traco" ? COR_TRACO : corEsp === "grafia" ? COR_GRAFIA : COR_NAO_POSSUI,
                              color: `var(--cel-${corEsp}-txt)`,
                            }
                          : {}),
                        ...(f.bg && !selectedCell ? { backgroundColor: f.bg } : {}),
                        ...clipStyle,
                      }}
                      onContextMenu={(e) => openContextMenu(e, rowIndex, colIndex)}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return; // botão direito: tratado por onContextMenu
                        if (editing) return; // editando esta célula: deixa o cursor do input
                        if (editingCell) {
                          // Outra célula está em edição: não previne o default p/ o blur salvar.
                          setIsDragging(true);
                          selectCell(rowIndex, colIndex, e.shiftKey);
                          focusGrid();
                          return;
                        }
                        e.preventDefault();
                        setIsDragging(true);
                        selectCell(rowIndex, colIndex, e.shiftKey);
                        gridRef.current?.focus();
                      }}
                      onMouseEnter={(e) => {
                        // Estende a seleção enquanto o botão estiver pressionado —
                        // inclusive ao retornar à grade após o ponteiro sair dela.
                        if ((isDragging || e.buttons === 1) && anchorCell) {
                          if (!isDragging) setIsDragging(true);
                          scheduleDragFocus({ row: rowIndex, col: colIndex });
                        }
                      }}
                      onClick={(e) => {
                        // Coluna de lista suspensa: um clique em QUALQUER parte da célula abre a
                        // lista. Shift/Ctrl/Cmd+clique continuam só selecionando (seleção em bloco).
                        if (listaCol && !editing && !e.shiftKey && !e.metaKey && !e.ctrlKey) startEditing(rowIndex, colIndex);
                      }}
                      onDoubleClick={() => startEditing(rowIndex, colIndex)}
                    >
                      {editing && listaCol ? (
                        <select
                          key={`edit:${c.id}:${col.key}`}
                          autoFocus
                          ref={(el) => {
                            // abre a lista na hora (um clique na setinha já mostra as opções)
                            if (el) setTimeout(() => { try { el.showPicker?.(); } catch { /* sem gesto do usuário: segue só focado */ } }, 0);
                          }}
                          data-grid-cell={`${rowIndex}:${colIndex}`}
                          defaultValue={value}
                          onChange={(e) => {
                            const next = e.target.value;
                            if (next !== value) {
                              recordEdit({ id: c.id, key: col.key, prev: value, next });
                              saveCellValue(c.id, col.key, next);
                            }
                            stopEditing(true);
                          }}
                          onBlur={() => stopEditing(false)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.preventDefault();
                              stopEditing(true);
                            }
                          }}
                          style={{ minWidth: colW(col) }}
                          className={`w-full rounded border border-indigo-300 bg-white px-2 ${padY} text-sm text-slate-700 outline-none`}
                        >
                          <option value="">— vazio —</option>
                          {value && !valorValidoNaLista(listaCol.opcoes, value) && <option value={value}>{value} (fora da lista)</option>}
                          {listaCol.opcoes?.map((o) => (
                            <option key={o.valor} value={o.valor}>{o.valor}</option>
                          ))}
                        </select>
                      ) : editing ? (
                        <textarea
                          key={`edit:${c.id}:${col.key}`}
                          autoFocus
                          rows={1}
                          data-grid-cell={`${rowIndex}:${colIndex}`}
                          defaultValue={editSeed ?? value}
                          onFocus={(e) => {
                            const el = e.currentTarget;
                            if (editSeed != null) {
                              const end = el.value.length;
                              el.setSelectionRange(end, end);
                            } else {
                              el.select();
                            }
                            // Cresce a altura conforme o conteúdo (quebra de linha ao vivo).
                            el.style.height = "auto";
                            el.style.height = `${el.scrollHeight}px`;
                          }}
                          onInput={(e) => {
                            const el = e.currentTarget;
                            el.style.height = "auto";
                            el.style.height = `${el.scrollHeight}px`;
                          }}
                          onBlur={(e) => {
                            const next = e.target.value;
                            if (next !== value) {
                              recordEdit({ id: c.id, key: col.key, prev: value, next });
                              saveCellValue(c.id, col.key, next);
                            }
                            stopEditing(false);
                          }}
                          onKeyDown={(e) => {
                            const maxRow = visible.length - 1;
                            const maxCol = unifiedCols.length - 1;
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.currentTarget.blur();
                              selectAndFocus(Math.min(maxRow, rowIndex + 1), colIndex);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              e.currentTarget.value = value;
                              e.currentTarget.blur();
                              selectAndFocus(rowIndex, colIndex);
                            } else if (e.key === "Tab") {
                              // Nas bordas, comita (blur) e deixa o foco sair da grade.
                              const atForwardEdge = !e.shiftKey && rowIndex === maxRow && colIndex === maxCol;
                              const atBackwardEdge = e.shiftKey && rowIndex === 0 && colIndex === 0;
                              if (atForwardEdge || atBackwardEdge) return;
                              e.preventDefault();
                              e.currentTarget.blur();
                              const target = e.shiftKey ? colIndex - 1 : colIndex + 1;
                              const nextCol = target > maxCol ? 0 : target < 0 ? maxCol : target;
                              const nextRow =
                                target > maxCol ? Math.min(maxRow, rowIndex + 1) : target < 0 ? Math.max(0, rowIndex - 1) : rowIndex;
                              selectAndFocus(nextRow, nextCol);
                            }
                          }}
                          style={{
                            minWidth: colW(col),
                            fontWeight: f.b ? 700 : undefined,
                            fontStyle: f.i ? "italic" : undefined,
                            textDecoration: f.s ? "line-through" : undefined,
                            color: f.color || undefined,
                            textAlign: f.align || undefined,
                          }}
                          className={`w-full resize-none overflow-hidden whitespace-pre-wrap break-words bg-transparent px-2 ${padY} leading-snug outline-none ${
                            !f.color && col.key === "telefonePrefeitura" && c.status === STATUS_INCORRETO
                              ? "text-amber-700"
                              : "text-slate-700"
                          }`}
                        />
                      ) : (
                        <div
                          data-grid-cell={`${rowIndex}:${colIndex}`}
                          style={{
                            width: span ? "auto" : colW(col),
                            maxWidth: span ? undefined : colW(col),
                            fontWeight: f.b ? 700 : undefined,
                            fontStyle: f.i ? "italic" : undefined,
                            textDecoration: f.s ? "line-through" : undefined,
                            color: f.color || undefined,
                            textAlign: f.align || undefined,
                          }}
                          className={`select-none whitespace-normal break-words rounded border border-transparent px-2 ${padY} ${
                            !f.color && col.key === "telefonePrefeitura" && c.status === STATUS_INCORRETO
                              ? "text-amber-700"
                              : "text-slate-700"
                          }`}
                        >
                          {listaCol ? (
                            <div className="flex min-h-[1.25rem] items-center justify-between gap-1">
                              <span className="min-w-0">
                          {value ? (
                            (() => {
                              const cor = corDaOpcao(listaCol.opcoes, value);
                              return cor ? (
                                <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${CORES_LISTA[cor].chip}`}>{value}</span>
                              ) : (
                                <span title="Esta opção não existe mais na lista" className="inline-block rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-xs text-slate-500">{value} · fora da lista</span>
                              );
                            })()
                          ) : listaCol.sistema === "validacao" ? (
                            <span className="text-slate-300">–</span>
                          ) : null}
                              </span>
                              <button
                                type="button"
                                tabIndex={-1}
                                aria-label="Abrir lista de opções"
                                title="Abrir lista de opções"
                                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                onClick={(e) => { e.stopPropagation(); startEditing(rowIndex, colIndex); }}
                                className={`grid h-5 w-5 shrink-0 place-items-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700 ${value ? "opacity-40 hover:opacity-100" : ""}`}
                              >
                                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                              </button>
                            </div>
                          ) : (
                            value || " "
                          )}
                        </div>
                      )}
                      {isActiveCell && !editing && (
                        <span
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setIsDragging(true);
                            gridRef.current?.focus();
                          }}
                          title="Arraste para selecionar mais células"
                          className="absolute -bottom-[3px] -right-[3px] z-20 h-2.5 w-2.5 cursor-crosshair rounded-full border-2 border-white bg-indigo-600"
                        />
                      )}
                    </td>
                    );
                  })}
                  {canEditHeaders && <td />}
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Abas por estado (UF) — rodapé estilo Excel: a aba ativa fica branca, um
          pouco mais alta e com borda (presa à planilha); as demais ficam cinzas
          e recuadas, separadas por tracinhos. */}
      <div className="relative -mt-2 flex shrink-0 items-end overflow-x-auto rounded-b-xl border-t border-slate-400/70 bg-slate-300 px-2 shadow-[0_-2px_8px_rgba(15,23,42,0.10)]">
        <button
          onClick={() => setTab(ALL)}
          className={`shrink-0 whitespace-nowrap px-4 text-sm transition ${
            tab === ALL
              ? "rounded-b-md border border-t-0 border-slate-400 bg-white pb-1.5 pt-2.5 font-semibold text-slate-800 shadow-sm"
              : "border-r border-slate-400/60 pb-1.5 pt-1.5 font-medium text-slate-600 hover:bg-white/60 hover:text-slate-900"
          }`}
        >
          Todas <span className="text-xs text-slate-500">({filteredTotal})</span>
        </button>
        {estados.map(([uf, n]) => (
          <button
            key={uf}
            onClick={() => setTab(uf)}
            onContextMenu={(e) => {
              if (!canEditHeaders || uf === NO_UF) return;
              e.preventDefault();
              if (uf.startsWith(PREFIXO_PAGINA)) setPaginaMenu({ nome: uf.slice(PREFIXO_PAGINA.length), x: e.clientX, y: e.clientY });
              else excluirAba(uf);
            }}
            title={canEditHeaders && uf !== NO_UF ? (uf.startsWith(PREFIXO_PAGINA) ? "Botão direito para renomear ou excluir a página" : "Botão direito para excluir a página") : undefined}
            className={`shrink-0 whitespace-nowrap px-4 text-sm transition ${
              tab === uf
                ? "rounded-b-md border border-t-0 border-slate-300 bg-white pb-1.5 pt-2.5 font-semibold text-slate-800"
                : "border-r border-slate-300 pb-1.5 pt-1.5 font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-700"
            }`}
          >
            {uf === NO_UF ? "Sem UF" : uf.startsWith(PREFIXO_PAGINA) ? uf.slice(PREFIXO_PAGINA.length) : ufSigla(uf)} <span className="text-xs text-slate-500">({estadosCompletos.get(uf) || 0}/{n})</span>
          </button>
        ))}
        {canEditHeaders && (
          <button
            onClick={(e) =>
              setNovaAbaRect((prev) => (prev ? null : e.currentTarget.getBoundingClientRect()))
            }
            disabled={criandoAba}
            title="Adicionar página (nome livre ou estado)"
            className="shrink-0 px-3 pb-1.5 pt-1.5 text-lg font-medium leading-none text-slate-500 transition hover:text-slate-800 disabled:opacity-40"
          >
            +
          </button>
        )}
      </div>

      {/* Seletor de UF da nova página — num portal, senão a rolagem da faixa de
          abas recortaria o menu e ele ficaria invisível. */}
      {novaAbaRect &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[70]" onMouseDown={() => setNovaAbaRect(null)} />
            <div
              className="fixed z-[71] max-h-72 w-44 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl"
              style={{
                // Abre para CIMA do botão (a faixa fica colada no rodapé da tela).
                bottom: Math.max(8, window.innerHeight - novaAbaRect.top + 6),
                left: Math.min(novaAbaRect.left, window.innerWidth - 188),
              }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <button onClick={criarPaginaLivre} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold text-indigo-700 transition hover:bg-indigo-50">
                <span className="text-base leading-none">+</span> Página com nome livre…
              </button>
              <div className="my-1 h-px bg-slate-200" />
              <p className="px-3 py-1 text-[11px] font-semibold uppercase text-slate-400">Ou por estado</p>
              {UFS_BRASIL.map((uf) => {
                const existe = allUfs.includes(uf);
                return (
                  <button
                    key={uf}
                    disabled={existe}
                    onClick={() => criarAba(uf)}
                    className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm text-slate-700 transition hover:bg-indigo-50 disabled:cursor-default disabled:text-slate-300 disabled:hover:bg-transparent"
                  >
                    {uf}
                    {existe && <span className="text-[10px] text-slate-300">já existe</span>}
                  </button>
                );
              })}
            </div>
          </>,
          document.body
        )}

      {tip && (
        <div
          className="pointer-events-none fixed z-[90] -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-800 px-2 py-1 text-xs font-medium text-white shadow-lg"
          style={{ left: tip.x, top: tip.y }}
        >
          {tip.text}
        </div>
      )}

      {/* Menu da aba de página livre (renomear/excluir) */}
      {paginaMenu && canEditHeaders &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[70]" onMouseDown={() => setPaginaMenu(null)} onContextMenu={(e) => { e.preventDefault(); setPaginaMenu(null); }} />
            <div className="fixed z-[71] w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-xl" style={{ bottom: Math.max(8, window.innerHeight - paginaMenu.y + 6), left: Math.min(paginaMenu.x, window.innerWidth - 200) }}>
              <p className="truncate px-3 py-1 text-[11px] font-semibold uppercase text-slate-400">{paginaMenu.nome}</p>
              <button onClick={() => renomearPagina(paginaMenu.nome)} className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">Renomear página</button>
              <button onClick={() => excluirPaginaLivre(paginaMenu.nome)} className="block w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50">Excluir página</button>
            </div>
          </>,
          document.body
        )}

      {/* Mover linhas para uma página */}
      {moverIds && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && setMoverIds(null)}>
          <div role="dialog" aria-modal="true" className="flex max-h-[80vh] w-full max-w-sm flex-col rounded-2xl bg-white shadow-xl">
            <div className="border-b border-slate-100 px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-800">Mover para página</h2>
              <p className="mt-0.5 text-sm text-slate-500">{moverIds.length} linha(s) selecionada(s)</p>
            </div>
            <ul className="flex-1 overflow-y-auto px-3 py-2">
              {paginasLivres.map((n) => (
                <li key={n}>
                  <button onClick={() => moverParaPagina(n)} className="flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700">{n}</button>
                </li>
              ))}
              <li><div className="my-1 h-px bg-slate-100" /></li>
              <li>
                <button onClick={() => moverParaPagina(null)} className="flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm text-slate-500 hover:bg-slate-50">Tirar de qualquer página (voltar para “Todas”)</button>
              </li>
            </ul>
            <div className="flex justify-end border-t border-slate-100 px-6 py-3">
              <button onClick={() => setMoverIds(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* Editor do tipo da coluna (lista suspensa) — só admin */}
      {canEditHeaders && listaEditorKey && (() => {
        const col = customCols.find((c) => c.key === listaEditorKey);
        if (!col) return null;
        return (
          <ListaEditor
            titulo={col.label}
            inicial={{ tipo: col.tipo, opcoes: col.opcoes, padrao: col.padrao }}
            onFechar={() => setListaEditorKey(null)}
            onSalvar={(extra) => {
              saveCols(customCols.map((c) => (c.key === col.key ? { key: c.key, label: c.label, ...extra } : c)));
              setListaEditorKey(null);
              toast.success(
                extra.tipo === "lista" ? "Coluna salva como lista suspensa" : "Coluna salva como texto livre",
                extra.tipo === "lista"
                  ? `"${col.label}": clique na setinha ▾ de qualquer célula para escolher uma das ${extra.opcoes?.length ?? 0} opções.`
                  : `"${col.label}" voltou a aceitar qualquer texto.`,
              );
            }}
          />
        );
      })()}

      {/* Popup de exportação: escolher as colunas (checklist) */}
      {exportOpen && (() => {
        const itens = [
          ...unifiedCols.map((c) => ({
            key: c.key,
            label: c.kind === "custom" ? c.col.label : headerLabelFor(c.key, c.field.label),
          })),
          { key: "__situacao__", label: "Situação (status do telefone)" },
        ];
        const todas = itens.every((i) => exportSel.has(i.key));
        const nenhuma = itens.every((i) => !exportSel.has(i.key));
        const escolhidas = unifiedCols.filter((c) => exportSel.has(c.key)).length;
        const confirmar = () => {
          const p = new URLSearchParams();
          if (regiao) p.set("regiao", regiao);
          if (tab !== ALL && tab.startsWith(PREFIXO_PAGINA)) p.set("pagina", tab.slice(PREFIXO_PAGINA.length));
          else if (tab !== ALL) p.set("uf", tab);
          p.set("cols", unifiedCols.filter((c) => exportSel.has(c.key)).map((c) => c.key).join(","));
          if (!exportSel.has("__situacao__")) p.set("situacao", "0");
          const a = document.createElement("a");
          a.href = apiPath(`/api/bases/${baseId}/export?${p.toString()}`);
          a.click();
          setExportOpen(false);
        };
        return (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && setExportOpen(false)}>
            <div role="dialog" aria-modal="true" className="flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-xl">
              <div className="border-b border-slate-100 px-6 py-4">
                <h2 className="text-lg font-semibold text-slate-800">Exportar planilha</h2>
                <p className="mt-0.5 text-sm text-slate-500">Escolha as colunas que vão no arquivo (CSV).</p>
              </div>
              <div className="flex items-center justify-between px-6 py-2 text-xs">
                <button type="button" className="font-medium text-indigo-600 hover:underline" onClick={() => setExportSel(new Set(itens.map((i) => i.key)))}>Selecionar todas</button>
                <button type="button" className="text-slate-400 hover:text-slate-600" onClick={() => setExportSel(new Set())}>Limpar</button>
              </div>
              <ul className="flex-1 overflow-y-auto px-3 pb-2">
                {itens.map((i) => {
                  const on = exportSel.has(i.key);
                  return (
                    <li key={i.key}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => setExportSel((prev) => { const n = new Set(prev); if (on) n.delete(i.key); else n.add(i.key); return n; })}
                          className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
                        />
                        <span className="truncate">{i.label}</span>
                      </label>
                    </li>
                  );
                })}
                {itens.length === 1 && <li className="px-3 py-4 text-center text-sm text-slate-400">Esta planilha ainda não tem colunas.</li>}
              </ul>
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-4">
                <span className="text-xs text-slate-400">{escolhidas} de {unifiedCols.length} colunas{todas ? " (todas)" : ""}</span>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setExportOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancelar</button>
                  <button type="button" disabled={nenhuma} onClick={confirmar} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">Exportar</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Menu de contexto (botão direito) */}
      {menu && (
        <>
          <div
            className="fixed inset-0 z-[60]"
            onMouseDown={() => setMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu(null);
            }}
          />
          <div
            className="fixed z-[61] min-w-[232px] rounded-lg border border-slate-200 bg-white py-1.5 shadow-xl"
            style={{
              top: Math.min(menu.y, window.innerHeight - 220),
              left: Math.min(menu.x, window.innerWidth - 252),
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            {menu.type === "column" ? (
              <>
                <MenuRow
                  icon={
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
                    </svg>
                  }
                  label={selCols > 1 ? `Limpar ${selCols} colunas` : "Limpar coluna"}
                  onClick={() => clearColumns(selColIndices.length ? selColIndices : [menu.col])}
                />
                <MenuRow
                  icon={
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M3 3l18 18" strokeLinecap="round" />
                      <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" strokeLinecap="round" />
                      <path d="M9.5 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7a12.2 12.2 0 0 1-2.3 3.5" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M6.6 6.7A12.4 12.4 0 0 0 2.5 12C3.5 14.5 7 19 12 19a10.8 10.8 0 0 0 4.1-.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  }
                  label={selCols > 1 ? `Ocultar ${selCols} colunas` : "Ocultar coluna"}
                  onClick={() => hideColumns(selColIndices.length ? selColIndices : [menu.col])}
                />
                <div className="my-1 h-px bg-slate-200" />
                <MenuRow
                  icon={
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M3 6h18" strokeLinecap="round" />
                      <path d="M8 6V4h8v2" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M19 6l-1 14H6L5 6" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M10 11v5M14 11v5" strokeLinecap="round" />
                    </svg>
                  }
                  label={selCols > 1 ? `Excluir ${selCols} colunas` : "Excluir coluna"}
                  onClick={() => excluirColunas(selColIndices.length ? selColIndices : [menu.col])}
                />
              </>
            ) : menu.type === "customcolumn" ? (
              <>
                <MenuRow
                  icon={
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
                    </svg>
                  }
                  label="Limpar coluna"
                  onClick={() => {
                    const idx = unifiedIndexOf.get(menu.colKey);
                    if (idx !== undefined) clearColumns([idx]);
                  }}
                />
                <MenuRow
                  icon={
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M3 3l18 18" strokeLinecap="round" />
                      <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" strokeLinecap="round" />
                      <path d="M9.5 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7a12.2 12.2 0 0 1-2.3 3.5" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M6.6 6.7A12.4 12.4 0 0 0 2.5 12C3.5 14.5 7 19 12 19a10.8 10.8 0 0 0 4.1-.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  }
                  label="Ocultar coluna"
                  onClick={() => {
                    const idx = unifiedIndexOf.get(menu.colKey);
                    if (idx !== undefined) hideColumns([idx]);
                  }}
                />
                {canEditHeaders && customCols.find((c) => c.key === menu.colKey)?.sistema !== "validacao" && (
                  <MenuRow
                    icon={
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <rect x="3" y="5" width="18" height="14" rx="2" />
                        <path d="m9 11 3 3 3-3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    }
                    label="Tipo da coluna (lista suspensa)…"
                    onClick={() => {
                      setListaEditorKey(menu.colKey);
                      setMenu(null);
                    }}
                  />
                )}
                <div className="my-1 h-px bg-slate-200" />
                <MenuRow
                  icon={
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M3 6h18" strokeLinecap="round" />
                      <path d="M8 6V4h8v2" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M19 6l-1 14H6L5 6" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M10 11v5M14 11v5" strokeLinecap="round" />
                    </svg>
                  }
                  label="Excluir coluna (permanente)"
                  disabled={customCols.find((c) => c.key === menu.colKey)?.sistema === "validacao"}
                  onClick={() => {
                    deleteCustomCol(menu.colKey);
                    setMenu(null);
                  }}
                />
              </>
            ) : (
              <>
            <MenuRow
              icon={
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M8.5 7.5 20 18M8.5 16.5 20 6" strokeLinecap="round" /></svg>
              }
              label="Recortar"
              shortcut="⌘X"
              disabled={selectedCount === 0}
              onClick={() => {
                cutSelectedCells();
                setMenu(null);
              }}
            />
            <MenuRow
              icon={
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
              }
              label="Copiar"
              shortcut="⌘C"
              disabled={selectedCount === 0}
              onClick={() => {
                copySelectedCells();
                setMenu(null);
              }}
            />
            <MenuRow
              icon={
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="6" y="4" width="12" height="16" rx="2" /><rect x="9" y="2.5" width="6" height="4" rx="1" /></svg>
              }
              label="Colar"
              shortcut="⌘V"
              onClick={() => {
                pasteFromClipboard();
                setMenu(null);
              }}
            />
            <div
              className="relative"
              onMouseEnter={() => setPasteSpecialOpen(true)}
              onMouseLeave={() => setPasteSpecialOpen(false)}
            >
              <MenuRow
                icon={
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="6" y="4" width="12" height="16" rx="2" /><rect x="9" y="2.5" width="6" height="4" rx="1" /></svg>
                }
                label="Colar especial"
                arrow
              />
              {pasteSpecialOpen && (
                <div className="absolute left-full top-0 -ml-1 min-w-[208px] rounded-lg border border-slate-200 bg-white py-1.5 shadow-xl">
                  <MenuRow
                    label="Colar valores apenas"
                    onClick={() => {
                      pasteSpecial(false);
                      setMenu(null);
                    }}
                  />
                  <MenuRow
                    label="Colar transposto"
                    onClick={() => {
                      pasteSpecial(true);
                      setMenu(null);
                    }}
                  />
                </div>
              )}
            </div>
              {/* Mesclar/Desmesclar células (estilo Excel) */}
              {(selectedCount >= 2 || selectionHasMerge) && (
                <>
                  <div className="my-1 h-px bg-slate-200" />
                  {selectedCount >= 2 && (
                    <MenuRow
                      icon={
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M9 5v14M15 5v14M3 12h6m6 0h6" /><path d="m10.5 10 2 2-2 2M13.5 10l-2 2 2 2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      }
                      label="Mesclar células"
                      onClick={() => {
                        mergeSelectedCells();
                        setMenu(null);
                      }}
                    />
                  )}
                  {selectionHasMerge && (
                    <MenuRow
                      icon={
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 12h18M12 5v14" /></svg>
                      }
                      label="Desmesclar células"
                      onClick={() => {
                        unmergeSelectedCells();
                        setMenu(null);
                      }}
                    />
                  )}
                </>
              )}

              {/* Linhas — insere/exclui conforme a seleção (N = linhas selecionadas) */}
              <div className="my-1 h-px bg-slate-200" />
              <MenuRow
                icon={<span className="text-xl leading-none">+</span>}
                label={selRows > 1 ? `Inserir ${selRows} linhas acima` : "Inserir linha acima"}
                onClick={() => {
                  if (selBounds) insertRowNear(selBounds.startRow, "above", selRows);
                }}
              />
              <MenuRow
                icon={<span className="text-xl leading-none">+</span>}
                label={selRows > 1 ? `Inserir ${selRows} linhas abaixo` : "Inserir linha abaixo"}
                onClick={() => {
                  if (selBounds) insertRowNear(selBounds.endRow, "below", selRows);
                }}
              />
              {canDelete && (
                <MenuRow
                  icon={
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M3 6h18" strokeLinecap="round" />
                      <path d="M8 6V4h8v2" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M19 6l-1 14H6L5 6" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M10 11v5M14 11v5" strokeLinecap="round" />
                    </svg>
                  }
                  label={selRows > 1 ? `Excluir ${selRows} linhas` : "Excluir linha"}
                  disabled={selectedCount === 0}
                  onClick={() => deleteRows(selRowIndices)}
                />
              )}
              <MenuRow
                icon={
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M3 3l18 18" strokeLinecap="round" />
                    <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" strokeLinecap="round" />
                    <path d="M9.5 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7a12.2 12.2 0 0 1-2.3 3.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M6.6 6.7A12.4 12.4 0 0 0 2.5 12C3.5 14.5 7 19 12 19a10.8 10.8 0 0 0 4.1-.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                }
                label={selRows > 1 ? `Ocultar ${selRows} linhas` : "Ocultar linha"}
                onClick={() => hideRows(selRowIndices)}
              />
              <MenuRow
                icon={
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" strokeLinejoin="round" />
                    <path d="M12 11v5m0 0-2-2m2 2 2-2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                }
                label={selRows > 1 ? `Mover ${selRows} linhas para página…` : "Mover para página…"}
                onClick={() => abrirMover(selRowIndices)}
              />

              {/* Colunas — campos fixos: dá pra ocultar (não excluir de verdade) */}
              {canEditHeaders && (
                <>
                  <div className="my-1 h-px bg-slate-200" />
                  <MenuRow
                    icon={<span className="text-base leading-none">+</span>}
                    label="Inserir coluna personalizada"
                    onClick={() => { addCustomCol(); setMenu(null); }}
                  />
                  <MenuRow
                    icon={
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <path d="M3 3l18 18" strokeLinecap="round" />
                        <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" strokeLinecap="round" />
                        <path d="M9.5 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7a12.2 12.2 0 0 1-2.3 3.5" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M6.6 6.7A12.4 12.4 0 0 0 2.5 12C3.5 14.5 7 19 12 19a10.8 10.8 0 0 0 4.1-.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    }
                    label={selCols > 1 ? `Ocultar ${selCols} colunas` : "Ocultar coluna"}
                    onClick={() => hideColumns(selColIndices)}
                  />
                  <MenuRow
                    icon={
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <path d="M3 6h18" strokeLinecap="round" />
                        <path d="M8 6V4h8v2" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M19 6l-1 14H6L5 6" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M10 11v5M14 11v5" strokeLinecap="round" />
                      </svg>
                    }
                    label={selCols > 1 ? `Excluir ${selCols} colunas` : "Excluir coluna"}
                    onClick={() => excluirColunas(selColIndices)}
                  />
                </>
              )}

              {/* Limpar o conteúdo das células selecionadas */}
              <div className="my-1 h-px bg-slate-200" />
              <MenuRow
                icon={
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
                  </svg>
                }
                label="Limpar conteúdo"
                disabled={selectedCount === 0}
                onClick={() => {
                  clearSelectedCells();
                  setMenu(null);
                }}
              />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
