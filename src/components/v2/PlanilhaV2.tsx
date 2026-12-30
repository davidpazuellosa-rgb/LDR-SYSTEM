"use client";

// Planilha da V2, como na maquete: uma barra de ferramentas só (contagens, desfazer, formatação,
// colunas, exibição, filtro de escrita, só incompletas, visões, edição em massa, busca, quem está
// aqui, histórico, importar/exportar), a grade (Cidade, UF, Contato e as colunas, com cabeçalho que
// ordena) e, colada no rodapé, as páginas por UF e a legenda. Usa as mesmas APIs da V1.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { apiPath } from "@/lib/path";
import { salvarLote, chaveLote, MINIMO_LOTE } from "@/lib/salvar-lote";
import { useToast } from "@/components/Toast";
import { useTitle } from "@/components/TitleContext";
import Avatar from "@/components/v2/Avatar";
import { useRealtimeSheet, type EditItem, type ReorderPayload, type RowsPayload, type LayoutPayload } from "@/lib/useRealtimeSheet";
import { orderColumns, type CustomCol } from "@/lib/base-columns";
import { CONTACT_FIELD_KEYS } from "@/lib/contact-fields";
import { chavesExigidas } from "@/lib/linha-cores";
import { valorConta, NAO_POSSUI } from "@/lib/valor-conta";
import { estadoDaCelula, ufSiglaEstrita } from "@/lib/uf";
import { PREFIXO_PAGINA, PAGINA_COL } from "@/lib/base-abas";
import { ehColunaValidacao, contarValidacao } from "@/lib/validacao";
import { CORES_LISTA, corDaOpcao } from "@/lib/coluna-lista";
import { paginaDe, paginasDoRodape, filtrar, linhaVazia, porLinha, classeCelula, dicaCelula, lerColagem, formatoTelefone, temTraco, temGrafia, desenharMesclas, mesclaDe, SEM_UF, type Linha, type Valores, type CellFmt, type Escrita, type Mescla } from "@/components/v2/planilha";

type Pode = { admin: boolean; importar: boolean; exportar: boolean; excluir: boolean };
type Props = {
  baseId: string; nome: string; orgao: string; regiao: string | null; me: { id: string; nome: string };
  linhasIniciais: Linha[]; customIniciais: Valores; formatosIniciais: Record<string, Record<string, CellFmt>>;
  colunas: CustomCol[]; rotulos: Record<string, string>; ordem: string[]; ocultas: string[]; excluidas: string[];
  abas: string[]; paginas: string[]; validar: boolean; ordenadoPor: { key: string; dir: "asc" | "desc" } | null;
  salvoEm: string | null; pode: Pode; mesclas: Mescla[];
};
type Mud = { id: string; key: string; de: string; para: string };
type Acao = { tipo: "cel"; itens: Mud[] } | { tipo: "fmt"; id: string; de: Record<string, CellFmt>; para: Record<string, CellFmt> };
type Pop = "cor" | "bg" | "al" | "cols" | "exib" | "aa" | "views" | "busca" | null;
type Modal = "massa" | "coluna" | "pagina" | null;
type Visao = { n: string; pagina: string; q: string; inc: boolean; escrita: Escrita };

const NATIVAS = new Set<string>(CONTACT_FIELD_KEYS);
const TELEFONES = new Set(["telefonePrefeitura", "whatsapp"]);
const CORES_TX = ["#0d2149", "#e11d48", "#d97706", "#00a651", "#2563eb", "#7c3aed", "#64748b"];
const CORES_BG = ["#fde8ed", "#fdf1dc", "#e3f6ec", "#e7f1fb", "#efedff", "#f1f4f8", "#fff7c2"];
const ALTURA = { compacta: 34, normal: 40, ampla: 48 } as const;
const MAX_HIST = 100;

// Ícones (traço 1.8, como na maquete).
const P: Record<string, ReactNode> = {
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13 7 4 4" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></>,
  redo: <><path d="m15 14 5-5-5-5" /><path d="M20 9H9a5 5 0 0 0 0 10h3" /></>,
  bucket: <><path d="m19 11-8-8-8 8 8 8z" /><path d="M5 11h14M20 15s2 2.3 2 3.5a2 2 0 0 1-4 0c0-1.2 2-3.5 2-3.5" /></>,
  alignL: <path d="M4 6h16M4 12h10M4 18h14" />, alignC: <path d="M4 6h16M7 12h10M5 18h14" />, alignR: <path d="M4 6h16M10 12h10M6 18h14" />,
  merge: <><path d="M4 5v14M20 5v14" /><path d="M8 12h8M13 9l3 3-3 3M11 9l-3 3 3 3" /></>,
  eyeoff: <><path d="M3 3l18 18" /><path d="M10.6 6.1A10 10 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.6 3.2M6.3 7.6A17 17 0 0 0 3 12s4 6 9 6a9 9 0 0 0 4.3-1.1" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
  sliders: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  filter: <path d="M4 5h16l-6 8v5l-4 2v-7z" />,
  bookmark: <path d="M6 4h12v17l-6-4-6 4z" />,
  layers: <><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>,
  upload: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v4h16v-4" /></>,
  download: <><path d="M12 4v12M7 11l5 5 5-5" /><path d="M4 16v4h16v-4" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  note: <><path d="M5 4h14v12l-4 4H5z" /><path d="M15 20v-4h4M8 9h8M8 13h5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  sort: <path d="m8 9 4-4 4 4M8 15l4 4 4-4" />, up: <path d="m6 15 6-6 6 6" />, down: <path d="m6 9 6 6 6-6" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
};
const I = ({ n, t = 17 }: { n: string; t?: number }) => (
  <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>
);
const tbCls = (on?: boolean) => `inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-[7px] text-[12.5px] font-medium disabled:cursor-default disabled:opacity-40 ${on ? "bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]" : "text-[var(--v2-mudo)] enabled:hover:bg-[var(--v2-sup2)] enabled:hover:text-[var(--v2-tinta)]"}`;
const Sep = () => <span className="mx-1.5 h-5 w-px shrink-0 bg-[var(--v2-linha)]" />;
const popCls = "absolute top-10 z-40 min-w-[240px] rounded-[12px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-3 shadow-[0_12px_40px_rgba(13,33,73,.14)]";
const popT = "mb-2 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]";
const btnS = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[12.5px] font-medium text-[var(--v2-texto)] hover:border-[var(--v2-fraco)]";
const btnP = "inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--v2-pri)] px-3 text-[12.5px] font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50";

function ler<T>(chave: string, padrao: T): T {
  try { const v = localStorage.getItem(chave); return v ? { ...padrao, ...JSON.parse(v) } : padrao; } catch { return padrao; }
}

export default function PlanilhaV2(p: Props) {
  const toast = useToast();
  const { setTitle, setTrail, setSaved } = useTitle();
  const [linhas, setLinhas] = useState<Linha[]>(p.linhasIniciais);
  const [custom, setCustom] = useState<Valores>(p.customIniciais);
  const [fmt, setFmt] = useState(p.formatosIniciais);
  const [colunas, setColunas] = useState(p.colunas);
  const [rotulos, setRotulos] = useState(p.rotulos);
  const [ordemCols, setOrdemCols] = useState(p.ordem);
  const [ocultas, setOcultas] = useState(() => new Set(p.ocultas));
  const [abas, setAbas] = useState(p.abas);
  const [paginas, setPaginas] = useState(p.paginas);
  const [validar, setValidar] = useState(p.validar);
  const [ord, setOrd] = useState(p.ordenadoPor);
  const [mesclas, setMesclas] = useState<Mescla[]>(p.mesclas);

  const [pagina, setPagina] = useState("");
  const [q, setQ] = useState("");
  const [inc, setInc] = useState(false);
  const [escrita, setEscrita] = useState<Escrita>("todas");
  const [exib, setExib] = useState({ cores: true, dens: "compacta" as keyof typeof ALTURA, zoom: 100 });
  const [visoes, setVisoes] = useState<Visao[]>([]);
  const [pop, setPop] = useState<Pop>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [historico, setHistorico] = useState<null | { carregando: boolean; itens: { eventoId: string; cidade: string; estado: string; campo: string; de: string; para: string; em: string; por?: string }[] }>(null);
  const [msg, setMsg] = useState<ReactNode>(null);

  const [sel, setSel] = useState<Set<string>>(new Set());
  const [cur, setCur] = useState<{ r: number; c: number } | null>(null);
  const [ext, setExt] = useState<{ r: number; c: number } | null>(null); // outra ponta da seleção (Shift ou arrastar)
  const arrastando = useRef(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null); // menu do botão direito
  const [caixaColar, setCaixaColar] = useState(false); // quando o navegador não deixa ler a área de transferência
  const [edit, setEdit] = useState<{ valor: string } | null>(null);
  // Referência imediata do texto em edição: quem digita rápido manda teclas antes de o campo aparecer.
  const editRef = useRef<{ valor: string } | null>(null);
  const mudarEdit = (v: { valor: string } | null) => { editRef.current = v; setEdit(v); };
  const [hist, setHist] = useState<Acao[]>([]);
  const [refazer, setRefazer] = useState<Acao[]>([]);
  const [topo, setTopo] = useState(0);
  const [altura, setAltura] = useState(600);
  const grade = useRef<HTMLDivElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  // Título da aba e do topo, com a trilha de volta para Bases.
  useEffect(() => {
    setTitle(p.nome);
    setTrail([{ label: "Bases de Dados", href: "/bases" }, { label: p.orgao }]);
    if (p.salvoEm) setSaved({ state: "saved", at: new Date(p.salvoEm).getTime() });
    return () => { setTitle(""); setTrail([]); setSaved(null); };
  }, [p.nome, p.orgao, p.salvoEm, setTitle, setTrail, setSaved]);

  useEffect(() => {
    setExib((e) => ler("v2:planilha:exib", e));
    setVisoes(ler<{ l: Visao[] }>(`v2:visoes:${p.baseId}`, { l: [] }).l);
  }, [p.baseId]);
  useEffect(() => { try { localStorage.setItem("v2:planilha:exib", JSON.stringify(exib)); } catch {} }, [exib]);

  // ----- colunas -----
  // Mesmas colunas e mesma ordem da V1: excluídas não existem, ocultas não aparecem (Cidade e UF inclusive).
  const todas = useMemo(() => orderColumns({ labels: rotulos, cols: colunas, order: ordemCols, hidden: p.excluidas }), [rotulos, colunas, ordemCols, p.excluidas]);
  // A Cidade fica SEMPRE fixa à esquerda (mesmo quando a ordem salva a põe mais à frente): é ela que
  // diz em qual linha a pessoa está. Sem isso, quem rolava para as colunas da direita perdia a
  // cidade de vista e preenchia a linha vizinha.
  const visiveis = useMemo(() => {
    const v = todas.filter((c) => !ocultas.has(c.key));
    const i = v.findIndex((c) => c.key === "cidade");
    return i > 0 ? [v[i], ...v.slice(0, i), ...v.slice(i + 1)] : v;
  }, [todas, ocultas]);
  const chavesGrade = useMemo(() => visiveis.map((c) => c.key), [visiveis]);
  // Cidade e UF, quando abrem a planilha, ficam antes da coluna Contato; senão Contato vem primeiro.
  const nAntes = useMemo(() => { let n = 0; while (n < 2 && (chavesGrade[n] === "cidade" || chavesGrade[n] === "estado")) n++; return n; }, [chavesGrade]);
  const colDe = useCallback((k: string) => colunas.find((c) => c.key === k), [colunas]);
  const exigidas = useMemo(() => chavesExigidas(ocultas, colunas), [ocultas, colunas]);
  const exigidasSet = useMemo(() => new Set(exigidas), [exigidas]);
  const chavesTexto = useMemo(() => todas.map((c) => c.key), [todas]);

  const val = useCallback((l: Linha, k: string) => (NATIVAS.has(k) ? String(l[k] ?? "") : custom[l.id]?.[k] ?? ""), [custom]);
  // Valor ATUAL de uma célula por id (lido na hora, não do render em que a função foi criada).
  const atualRef = useRef<{ val: (id: string, k: string) => string }>({ val: () => "" });
  atualRef.current = { val: (id: string, k: string) => { const l = linhas.find((x) => x.id === id); return l ? val(l, k) : ""; } };
  // Guardados por linha (só a linha que mudou é recalculada).
  const cache = useRef({
    completa: porLinha((l, cv) => cacheDeps.current.exigidas.every((k) => valorConta(NATIVAS.has(k) ? String(l[k] ?? "") : cv?.[k] ?? ""))),
    vazia: porLinha((l, cv) => linhaVazia(l, { [l.id]: cv ?? {} })),
    traco: porLinha((l, cv) => temTraco(l, { [l.id]: cv ?? {} }, cacheDeps.current.chaves)),
    grafia: porLinha((l, cv) => temGrafia(l, { [l.id]: cv ?? {} }, cacheDeps.current.chaves)),
  }).current;
  const cacheDeps = useRef({ exigidas, chaves: chavesTexto });
  cacheDeps.current = { exigidas, chaves: chavesTexto };
  const completa = useCallback((l: Linha) => cache.completa(l, custom[l.id], exigidas), [cache, custom, exigidas]);
  const vazia = useCallback((l: Linha) => cache.vazia(l, custom[l.id], null), [cache, custom]);

  // Linhas visíveis CONGELADAS enquanto se edita (como na V1): editar, completar ou limpar uma célula
  // (sua ou de um colega) não tira nem põe linha na tela. A lista só muda ao trocar página/filtro/busca
  // ou quando entram, saem ou mudam de ordem as linhas. Antes, uma linha que sumia do filtro deslocava
  // todas as de baixo e a pessoa passava a digitar/apagar na cidade vizinha.
  const atual = useRef({ linhas, custom, completa });
  atual.current = { linhas, custom, completa };
  const chaveLinhas = useMemo(() => linhas.map((l) => l.id).join("|"), [linhas]);
  const idsVis = useMemo(
    () => filtrar(atual.current.linhas, atual.current.custom, { pagina, q, inc, escrita, chaves: chavesTexto, completa: atual.current.completa }).map((l) => l.id),
    [chaveLinhas, pagina, q, inc, escrita, chavesTexto], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const porId = useMemo(() => new Map(linhas.map((l) => [l.id, l])), [linhas]);
  const vis = useMemo(() => idsVis.map((id) => porId.get(id)).filter((l): l is Linha => !!l), [idsVis, porId]);
  const rodape = useMemo(() => paginasDoRodape(linhas, custom, abas, paginas, vazia), [linhas, custom, abas, paginas, vazia]);
  const daPagina = useMemo(() => (pagina ? linhas.filter((l) => paginaDe(l, custom) === pagina) : linhas).filter((l) => !vazia(l)), [linhas, custom, pagina, vazia]);
  const feitas = useMemo(() => daPagina.filter(completa).length, [daPagina, completa]); // não reconta a cada tecla
  const falta = daPagina.length - feitas;
  const colValid = colunas.find(ehColunaValidacao);
  const contVal = useMemo(() => (validar && colValid ? contarValidacao(daPagina.map((l) => custom[l.id]?.[colValid.key])) : null), [validar, colValid, daPagina, custom]);

  // ----- tempo real -----
  const aoEditarRemoto = useCallback((edits: EditItem[]) => {
    const nat = edits.filter((e) => !e.custom), cus = edits.filter((e) => e.custom);
    if (nat.length) setLinhas((ls) => ls.map((l) => { const m = nat.filter((e) => e.id === l.id); return m.length ? { ...l, ...Object.fromEntries(m.map((e) => [e.key, e.value || null])) } : l; }));
    if (cus.length) setCustom((c) => { const n = { ...c }; for (const e of cus) n[e.id] = { ...(n[e.id] || {}), [e.key]: e.value }; return n; });
  }, []);
  const aoReordenarRemoto = useCallback((x: ReorderPayload) => {
    const pos = new Map(x.ids.map((id, i) => [id, i]));
    setLinhas((ls) => [...ls].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9)));
    setOrd(x.colKey ? { key: x.colKey, dir: x.dir } : null);
  }, []);
  const aoLinhasRemotas = useCallback((x: RowsPayload) => {
    if (x.op === "delete" && x.ids) { const fora = new Set(x.ids); setLinhas((ls) => ls.filter((l) => !fora.has(l.id))); }
    if (x.op === "insert" && x.contacts) setLinhas((ls) => [...ls, ...x.contacts!.map(paraLinha).filter((c) => !ls.some((l) => l.id === c.id))]);
  }, []);
  const aoLayoutRemoto = useCallback((x: LayoutPayload) => {
    if (x.hidden) setOcultas(new Set(x.hidden));
    if (x.merges) setMesclas(x.merges as Mescla[]);
    if (x.order) setOrdemCols(x.order);
    if (x.customCols) setColunas(x.customCols);
    if (x.headerLabels) setRotulos(x.headerLabels);
    if (typeof x.validar === "boolean") setValidar(x.validar);
    if (x.abas) { setAbas(x.abas.filter((a) => !a.startsWith(PREFIXO_PAGINA))); setPaginas(x.abas.filter((a) => a.startsWith(PREFIXO_PAGINA)).map((a) => a.slice(PREFIXO_PAGINA.length))); }
  }, []);
  const rt = useRealtimeSheet(p.baseId, p.me, aoEditarRemoto, aoReordenarRemoto, aoLinhasRemotas, aoLayoutRemoto);

  // ----- linha ativa: avisa o painel de notas -----
  // A seleção segue a CIDADE, não a posição: se a lista muda (colega classificou, linha entrou ou saiu),
  // o cursor vai junto com a linha; se a linha saiu da tela, a seleção (e a edição aberta) é cancelada.
  const visAntes = useRef(vis);
  useLayoutEffect(() => {
    const antes = visAntes.current;
    visAntes.current = vis;
    if (antes === vis || (antes.length === vis.length && antes.every((l, i) => l.id === vis[i].id))) return;
    const pos = new Map(vis.map((l, i) => [l.id, i]));
    const nova = (r: number) => (antes[r] ? pos.get(antes[r].id) : undefined);
    if (cur) {
      const r = nova(cur.r);
      if (r === undefined) {
        const aberta = editRef.current, linha = antes[cur.r], k = chavesGrade[cur.c];
        if (aberta && linha && k) gravar([{ id: linha.id, key: k, valor: aberta.valor }]); // não perde o que estava digitando
        setCur(null); setExt(null); mudarEdit(null); return;
      }
      if (r !== cur.r) setCur({ r, c: cur.c });
    }
    if (ext) { const r = nova(ext.r); setExt(r === undefined ? null : { r, c: ext.c }); }
  }, [vis]); // eslint-disable-line react-hooks/exhaustive-deps
  const ativa = cur ? vis[cur.r] : undefined;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("planilha:linha-ativa", { detail: { baseId: p.baseId, contactId: ativa?.id ?? null, cidade: ativa ? String(ativa.cidade || "") : "" } }));
  }, [ativa, p.baseId]);

  // ----- gravar -----
  const salvando = useRef(0);
  function marcarSalvo(ok: boolean) {
    salvando.current = Math.max(0, salvando.current - 1);
    if (!ok) setSaved({ state: "error", at: Date.now() });
    else if (salvando.current === 0) setSaved({ state: "saved", at: Date.now() });
  }

  // Valida, aplica na tela, grava (fixas: PATCH por linha; personalizadas: POST por célula) e avisa os colegas.
  async function gravar(pedidos: { id: string; key: string; valor: string }[], registrar = true) {
    const muds: Mud[] = [];
    let recusado = "";
    for (const pd of pedidos) {
      const l = linhas.find((x) => x.id === pd.id);
      if (!l) continue;
      const de = val(l, pd.key);
      let para = pd.valor.trim();
      if (pd.key === "estado") {
        const r = estadoDaCelula(para);
        if (!r.ok) { recusado = `“${para}” não é um estado. Use a sigla (ex.: BA) ou o nome.`; continue; }
        if (!r.valor && de.trim()) { recusado = "O estado não pode ficar vazio: a linha mudaria de página."; continue; }
        para = r.valor && ufSiglaEstrita(de) === r.valor ? de : r.valor;
      }
      const c = colDe(pd.key);
      if (c?.tipo === "lista" && para && !c.opcoes?.some((o) => o.valor === para)) { recusado = `“${para}” não está na lista de ${c.label}.`; continue; }
      if (para !== de) muds.push({ id: pd.id, key: pd.key, de, para });
    }
    if (recusado) toast.error("Valor recusado.", recusado);
    if (!muds.length) return;
    aplicar(muds.map((m) => ({ id: m.id, key: m.key, valor: m.para })));
    if (registrar) { setHist((h) => [...h.slice(-MAX_HIST + 1), { tipo: "cel", itens: muds }]); setRefazer([]); }
    await persistir(muds.map((m) => ({ id: m.id, key: m.key, valor: m.para })), muds);
  }
  function aplicar(itens: { id: string; key: string; valor: string }[]) {
    const nat = itens.filter((i) => NATIVAS.has(i.key)), cus = itens.filter((i) => !NATIVAS.has(i.key));
    if (nat.length) setLinhas((ls) => ls.map((l) => { const m = nat.filter((e) => e.id === l.id); return m.length ? { ...l, ...Object.fromEntries(m.map((e) => [e.key, e.valor || null])) } : l; }));
    if (cus.length) setCustom((cv) => { const n = { ...cv }; for (const e of cus) n[e.id] = { ...(n[e.id] || {}), [e.key]: e.valor }; return n; });
  }
  // Grava e avisa os colegas. Se um pedido falha, só as células DAQUELE pedido voltam ao valor
  // anterior, e só se ainda estiverem com o valor enviado (não apaga o que alguém escreveu depois).
  // Antes, uma falha desfazia o lote inteiro, inclusive o que já estava salvo.
  async function persistir(itens: { id: string; key: string; valor: string }[], desfazerSeFalhar: Mud[]) {
    setSaved({ state: "saving", at: Date.now() });
    salvando.current++;
    // Os colegas veem na HORA (não esperam o servidor terminar de gravar). Se falhar, recebem a correção.
    rt.broadcast(itens.map((i) => ({ id: i.id, key: i.key, value: i.valor, custom: !NATIVAS.has(i.key) || undefined })));
    // Validado é gravado célula a célula (tem regra própria); o resto, em lote quando são várias.
    const validacao = new Set(colunas.filter(ehColunaValidacao).map((c) => c.key));
    const emLote = itens.length >= MINIMO_LOTE ? itens.filter((i) => !validacao.has(i.key)) : [];
    const avulsos = itens.filter((i) => !emLote.includes(i));
    const pedidos: { itens: { id: string; key: string; valor: string }[]; p: Promise<{ ok: boolean; erro?: string; status?: number }> }[] = [];
    const porLinha = new Map<string, Record<string, string | null>>();
    for (const i of avulsos.filter((i) => NATIVAS.has(i.key))) porLinha.set(i.id, { ...(porLinha.get(i.id) || {}), [i.key]: i.valor || null });
    for (const [id, corpo] of porLinha) pedidos.push({ itens: avulsos.filter((i) => i.id === id && NATIVAS.has(i.key)), p: req(`/api/contacts/${id}`, "PATCH", corpo) });
    for (const i of avulsos.filter((i) => !NATIVAS.has(i.key))) pedidos.push({ itens: [i], p: req(`/api/contacts/${i.id}/custom`, "POST", { colKey: i.key, valor: i.valor || null }) });
    const [res, lote] = await Promise.all([Promise.all(pedidos.map((x) => x.p)), emLote.length ? salvarLote(emLote) : Promise.resolve(null)]);
    const falhou = [
      ...pedidos.filter((_, i) => !res[i].ok).flatMap((x) => x.itens),
      ...(lote ? emLote.filter((i) => lote.falhas.has(chaveLote(i))) : []),
    ];
    const chave = (x: { id: string; key: string }) => `${x.id}|${x.key}`;
    const falhas = new Set(falhou.map(chave));
    marcarSalvo(!falhou.length);
    if (!falhou.length) return;
    // Só volta o que falhou e ainda está com o valor enviado (não apaga o que alguém escreveu depois).
    const voltar = desfazerSeFalhar.filter((m) => falhas.has(chave(m)) && atualRef.current.val(m.id, m.key) === m.para);
    aplicar(voltar.map((m) => ({ id: m.id, key: m.key, valor: m.de })));
    // Os colegas já tinham recebido o valor: volta para eles também o que não foi salvo.
    const desfeitos = desfazerSeFalhar.filter((m) => falhas.has(chave(m)));
    if (desfeitos.length) rt.broadcast(desfeitos.map((m) => ({ id: m.id, key: m.key, value: m.de, custom: !NATIVAS.has(m.key) || undefined })));
    const primeira = res.find((r) => !r.ok);
    const status = primeira?.status ?? lote?.status;
    if (status === 401) toast.error("Sua sessão terminou: nada está sendo salvo.", "Recarregue a página e entre de novo.");
    else toast.error(falhou.length > 1 ? `${falhou.length} células não foram salvas.` : "Não foi possível salvar.", primeira?.erro || lote?.erro || "Verifique a internet. As células voltaram ao valor anterior.");
  }
  async function req(url: string, method: string, corpo?: unknown): Promise<{ ok: boolean; erro?: string; status?: number; dados?: Record<string, unknown> }> {
    const r = await fetch(apiPath(url), { method, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    return { ok: !!r?.ok, erro: d?.error, status: r?.status, dados: d };
  }

  // ----- formatação -----
  const celAtual = cur && ativa ? { id: ativa.id, key: chavesGrade[cur.c] } : null;
  const fmtAtual: CellFmt = celAtual ? fmt[celAtual.id]?.[celAtual.key] || {} : {};
  async function formatar(mudar: Partial<CellFmt>, registrar = true, alvo = celAtual) {
    if (!alvo) { toast.success("Clique numa célula primeiro."); return; }
    const de = fmt[alvo.id] || {};
    const novo = { ...(de[alvo.key] || {}), ...mudar };
    for (const k of Object.keys(novo) as (keyof CellFmt)[]) if (novo[k] === undefined || novo[k] === false || novo[k] === "") delete novo[k];
    const para = { ...de, [alvo.key]: novo };
    if (!Object.keys(novo).length) delete para[alvo.key];
    await gravarFmt(alvo.id, de, para, registrar);
  }
  async function gravarFmt(id: string, de: Record<string, CellFmt>, para: Record<string, CellFmt>, registrar: boolean) {
    setFmt((f) => ({ ...f, [id]: para }));
    if (registrar) { setHist((h) => [...h.slice(-MAX_HIST + 1), { tipo: "fmt", id, de, para }]); setRefazer([]); }
    setSaved({ state: "saving", at: Date.now() }); salvando.current++;
    const r = await req(`/api/contacts/${id}`, "PATCH", { formats: Object.keys(para).length ? para : null });
    marcarSalvo(r.ok);
    if (!r.ok) { setFmt((f) => ({ ...f, [id]: de })); toast.error("Não foi possível salvar a formatação.", r.erro || ""); }
  }

  // ----- desfazer / refazer -----
  async function desfazer() {
    const a = hist[hist.length - 1];
    if (!a) return;
    setMsg(null);
    setHist((h) => h.slice(0, -1)); setRefazer((r) => [...r, a]);
    if (a.tipo === "cel") {
      // Só desfaz a célula que ainda está como você deixou: se um colega escreveu depois, fica a dele.
      const itens = a.itens.filter((m) => atualRef.current.val(m.id, m.key) === m.para);
      if (itens.length < a.itens.length) toast.success("Parte não foi desfeita.", `${a.itens.length - itens.length} ${a.itens.length - itens.length === 1 ? "célula mudou" : "células mudaram"} depois (por você ou por um colega).`);
      if (!itens.length) return;
      aplicar(itens.map((m) => ({ id: m.id, key: m.key, valor: m.de })));
      await persistir(itens.map((m) => ({ id: m.id, key: m.key, valor: m.de })), itens.map((m) => ({ ...m, de: m.para, para: m.de })));
    }
    else await gravarFmt(a.id, a.para, a.de, false);
  }
  async function refazerAcao() {
    const a = refazer[refazer.length - 1];
    if (!a) return;
    setRefazer((r) => r.slice(0, -1)); setHist((h) => [...h, a]);
    if (a.tipo === "cel") {
      const itens = a.itens.filter((m) => atualRef.current.val(m.id, m.key) === m.de);
      if (itens.length < a.itens.length) toast.success("Parte não foi refeita.", "Algumas células mudaram depois.");
      if (!itens.length) return;
      aplicar(itens.map((m) => ({ id: m.id, key: m.key, valor: m.para })));
      await persistir(itens.map((m) => ({ id: m.id, key: m.key, valor: m.para })), itens);
    }
    else await gravarFmt(a.id, a.de, a.para, false);
  }

  // ----- ordenar (compartilhado com a equipe, como na V1) -----
  async function ordenar(k: string) {
    const dir: "asc" | "desc" = ord?.key === k && ord.dir === "asc" ? "desc" : "asc";
    const ordenadas = [...linhas].sort((a, b) => {
      const x = val(a, k), y = val(b, k);
      if (!x && y) return 1; if (x && !y) return -1;
      return x.localeCompare(y, "pt-BR", { numeric: true }) * (dir === "asc" ? 1 : -1);
    });
    const antes = linhas, ordAntes = ord;
    setLinhas(ordenadas); setOrd({ key: k, dir });
    const r = await req(`/api/bases/${p.baseId}/ordenar`, "PUT", { colKey: k, dir, ids: ordenadas.map((l) => l.id) });
    if (!r.ok) { setLinhas(antes); setOrd(ordAntes); toast.error("Não foi possível classificar.", r.erro || ""); return; }
    rt.broadcastReorder(ordenadas.map((l) => l.id), k, dir);
  }

  // ----- colunas ocultas -----
  async function alternarColuna(k: string, mostrar?: boolean) {
    const n = new Set(ocultas);
    if (mostrar ?? n.has(k)) n.delete(k); else n.add(k);
    const lista = k === "*" ? [...p.excluidas] : [...n];
    setOcultas(new Set(lista));
    const r = await req(`/api/bases/${p.baseId}/layout`, "PUT", { hidden: lista });
    if (!r.ok) { setOcultas(ocultas); toast.error("Não foi possível mudar as colunas.", r.erro || ""); return; }
    rt.broadcastLayout({ hidden: lista });
  }

  // ----- navegação e edição -----
  const alturaLinha = Math.round(ALTURA[exib.dens] * exib.zoom / 100);
  useEffect(() => {
    const g = grade.current;
    if (!g) return;
    const ro = new ResizeObserver(() => setAltura(g.clientHeight));
    ro.observe(g);
    return () => ro.disconnect();
  }, []);
  // Mescla que cruza a coluna Contato (entre UF e o resto) não dá para desenhar: fica sem mescla.
  const desenho = useMemo(() => {
    const antes = new Set(chavesGrade.slice(0, nAntes));
    return desenharMesclas(mesclas.filter((m) => !(m.colKeys.some((k) => antes.has(k)) && m.colKeys.some((k) => !antes.has(k)))), vis.map((l) => l.id), chavesGrade);
  }, [mesclas, vis, chavesGrade, nAntes]);
  let ini = Math.max(0, Math.floor(topo / alturaLinha) - 15);
  let fim = Math.min(vis.length, ini + Math.ceil(altura / alturaLinha) + 30);
  for (const [k, a] of desenho.ancora) { const r = +k.split(":")[0]; if (r < ini && r + a.rs > ini) ini = r; if (r < fim && r + a.rs > fim) fim = r + a.rs; }
  const faixa = cur ? { r1: Math.min(cur.r, (ext ?? cur).r), r2: Math.max(cur.r, (ext ?? cur).r), c1: Math.min(cur.c, (ext ?? cur).c), c2: Math.max(cur.c, (ext ?? cur).c) } : null;
  const naFaixa = (r: number, c: number) => !!faixa && r >= faixa.r1 && r <= faixa.r2 && c >= faixa.c1 && c <= faixa.c2;
  const celulasDaFaixa = () => {
    const out: { l: Linha; k: string }[] = [];
    if (!faixa) return out;
    for (let r = faixa.r1; r <= faixa.r2; r++) for (let c = faixa.c1; c <= faixa.c2; c++) if (vis[r] && chavesGrade[c]) out.push({ l: vis[r], k: chavesGrade[c] });
    return out;
  };
  useEffect(() => { const solta = () => { arrastando.current = false; }; window.addEventListener("mouseup", solta); return () => window.removeEventListener("mouseup", solta); }, []);
  const mesclaAtual = ativa && cur ? mesclaDe(mesclas, ativa.id, chavesGrade[cur.c]) : undefined;

  async function salvarMesclas(lista: Mescla[]) {
    const antes = mesclas;
    setMesclas(lista);
    const r = await req(`/api/bases/${p.baseId}/merges`, "PUT", { merges: lista });
    if (!r.ok) { setMesclas(antes); toast.error("Não foi possível salvar a mescla.", r.erro || ""); return; }
    rt.broadcastLayout({ merges: lista });
  }
  function mesclar() {
    if (!faixa || !ativa) { toast.success("Selecione duas ou mais células vizinhas.", "Arraste com o mouse ou use Shift + setas."); return; }
    if (faixa.r1 === faixa.r2 && faixa.c1 === faixa.c2) {
      if (mesclaAtual) { salvarMesclas(mesclas.filter((m) => m !== mesclaAtual)); toast.success("Células separadas."); }
      else toast.success("Selecione duas ou mais células vizinhas.", "Arraste com o mouse ou use Shift + setas.");
      return;
    }
    if (faixa.c1 < nAntes && faixa.c2 >= nAntes) { toast.error("Não dá para mesclar por cima da coluna Contato.", "Mescle Cidade e UF, ou as colunas à direita, separadamente."); return; }
    const ids = vis.slice(faixa.r1, faixa.r2 + 1).map((l) => l.id), keys = chavesGrade.slice(faixa.c1, faixa.c2 + 1);
    if (keys.some((k) => !NATIVAS.has(k))) { toast.error("Colunas personalizadas não mesclam.", "Só as colunas fixas da planilha podem ser mescladas."); return; }
    const resto = mesclas.filter((m) => !(m.rowIds.some((id) => ids.includes(id)) && m.colKeys.some((k) => keys.includes(k))));
    salvarMesclas([...resto, { anchorId: ids[0], anchorKey: keys[0], rowIds: ids, colKeys: keys }]);
    setCur({ r: faixa.r1, c: faixa.c1 }); setExt(null);
    toast.success("Células mescladas.", "Fica o texto da primeira célula. Clique em Mesclar de novo para separar.");
  }

  function irPara(r: number, c: number, estender = false) {
    const rr = Math.max(0, Math.min(vis.length - 1, r)), cc = Math.max(0, Math.min(chavesGrade.length - 1, c));
    if (estender && cur) setExt({ r: rr, c: cc }); else { setCur({ r: rr, c: cc }); setExt(null); }
    const g = grade.current;
    if (g) {
      const y = rr * alturaLinha, cab = 36;
      if (y < g.scrollTop) g.scrollTop = y;
      else if (y + alturaLinha + cab > g.scrollTop + g.clientHeight) g.scrollTop = y + alturaLinha + cab - g.clientHeight;
      requestAnimationFrame(() => g.querySelector<HTMLElement>(`td[data-rc="${rr}:${cc}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
    }
  }
  function comecar(inicial?: string) {
    if (!cur || !ativa) return;
    mudarEdit({ valor: inicial ?? val(ativa, chavesGrade[cur.c]) });
    setMsg(null);
  }
  async function terminar(salvar: boolean, mover?: "baixo" | "direita") {
    const atual = editRef.current;
    if (!atual || !cur || !ativa) { mudarEdit(null); return; }
    const k = chavesGrade[cur.c], v = atual.valor;
    mudarEdit(null);
    grade.current?.focus();
    // Move antes de esperar o servidor: o destino sai da tela de AGORA, não de uma lista que pode ter mudado.
    if (mover === "baixo") irPara(cur.r + 1, cur.c);
    if (mover === "direita") irPara(cur.r, cur.c + 1);
    if (salvar) {
      await gravar([{ id: ativa.id, key: k, valor: v }]);
      if (TELEFONES.has(k)) {
        const f = formatoTelefone(v);
        if (f && f !== v.trim()) {
          const id = ativa.id;
          setMsg(<><span className="rounded-full bg-[var(--v2-ambar-suave)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--v2-ambar)]">Formato sugerido</span><b className="text-[var(--v2-tinta)]">{f}</b><button type="button" className={btnP} onClick={() => { gravar([{ id, key: k, valor: f }]); setMsg(null); }}>Aplicar</button></>);
        }
      } else {
        const d = dicaCelula(v);
        if (d) setMsg(<span className="rounded-full bg-[var(--v2-ambar-suave)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--v2-ambar)]">{d}</span>);
      }
    }
  }
  function proximaVazia() {
    const pos = cur ? cur.r * chavesGrade.length + cur.c : -1;
    const total = vis.length * chavesGrade.length;
    for (let i = 1; i <= total; i++) {
      const n = (pos + i) % total, r = Math.floor(n / chavesGrade.length), c = n % chavesGrade.length;
      const l = vis[r], k = chavesGrade[c];
      if (exigidasSet.has(k) && !vazia(l) && !valorConta(val(l, k))) { irPara(r, c); grade.current?.focus(); return; }
    }
    toast.success("Nada a preencher nesta página.");
  }

  function teclas(e: React.KeyboardEvent) {
    if (e.target !== e.currentTarget) return; // teclas do campo de edição e dos botões ficam com eles
    if (editRef.current) {
      // O campo ainda não apareceu: guarda as letras e trata Enter/Esc aqui.
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); mudarEdit({ valor: editRef.current.valor + e.key }); }
      else if (e.key === "Enter") { e.preventDefault(); terminar(true, "baixo"); }
      else if (e.key === "Escape") terminar(false);
      return;
    }
    const ctrl = e.ctrlKey || e.metaKey, k = e.key;
    if (ctrl && k.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); desfazer(); return; }
    if (ctrl && (k.toLowerCase() === "y" || (k.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); refazerAcao(); return; }
    if (ctrl && k.toLowerCase() === "b") { e.preventDefault(); formatar({ b: !fmtAtual.b }); return; }
    if (ctrl && k.toLowerCase() === "i") { e.preventDefault(); formatar({ i: !fmtAtual.i }); return; }
    if (ctrl && (k.toLowerCase() === "c" || k.toLowerCase() === "x")) return; // o navegador dispara copiar/recortar (onCopy/onCut)
    if (!cur) { if (k.startsWith("Arrow") && vis.length && chavesGrade.length) { e.preventDefault(); irPara(0, 0); } return; }
    const ponta = e.shiftKey && k.startsWith("Arrow") ? ext ?? cur : cur, est = e.shiftKey && k.startsWith("Arrow");
    if (k === "ArrowDown") { e.preventDefault(); irPara(ponta.r + 1, ponta.c, est); }
    else if (k === "ArrowUp") { e.preventDefault(); irPara(ponta.r - 1, ponta.c, est); }
    else if (k === "ArrowRight" || (k === "Tab" && !e.shiftKey)) { e.preventDefault(); irPara(ponta.r, ponta.c + 1, est); }
    else if (k === "ArrowLeft" || (k === "Tab" && e.shiftKey)) { e.preventDefault(); irPara(ponta.r, ponta.c - 1, est); }
    else if (k === "Enter" || k === "F2") { e.preventDefault(); comecar(); }
    else if (k === "Delete" || k === "Backspace") { e.preventDefault(); gravar(celulasDaFaixa().map(({ l, k: kk }) => ({ id: l.id, key: kk, valor: "" }))); }
    else if (k === "Escape") { if (ext) setExt(null); else { setCur(null); setMsg(null); } }
    else if (k.length === 1 && !ctrl && !e.altKey && !colDe(chavesGrade[cur.c])?.tipo) { e.preventDefault(); comecar(k); }
    else if (k.toLowerCase() === "n" && !ctrl) proximaVazia();
  }
  function colar(e: React.ClipboardEvent) {
    if (editRef.current || !cur) return;
    const txt = e.clipboardData.getData("text/plain");
    if (!txt) return;
    e.preventDefault();
    colarTexto(txt);
  }
  // Texto da seleção no formato do Excel (colunas por tab, linhas por quebra).
  const textoDaFaixa = () => (faixa ? vis.slice(faixa.r1, faixa.r2 + 1).map((l) => chavesGrade.slice(faixa.c1, faixa.c2 + 1).map((kk) => val(l, kk)).join("\t")).join("\n") : "");
  // Copiar/recortar pelo teclado: evento nativo, não precisa de permissão.
  function aoCopiar(e: React.ClipboardEvent, recortar = false) {
    if (editRef.current || !faixa) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", textoDaFaixa());
    if (recortar) limparFaixa();
  }
  async function copiarFaixa(): Promise<boolean> {
    try { await navigator.clipboard.writeText(textoDaFaixa()); return true; } catch { /* tenta o jeito antigo */ }
    grade.current?.focus();
    if (document.execCommand("copy")) return true;
    toast.error("O navegador não deixou copiar.", "Use Ctrl+C (Cmd+C no Mac).");
    return false;
  }
  const limparFaixa = () => gravar(celulasDaFaixa().map(({ l, k: kk }) => ({ id: l.id, key: kk, valor: "" })));
  async function colarDoMenu() {
    let txt = "";
    try { txt = await navigator.clipboard.readText(); } catch { setCaixaColar(true); return; }
    if (txt) colarTexto(txt);
  }
  function colarTexto(txt: string) {
    if (!cur) return;
    const m = lerColagem(txt);
    if (!m.length) return;
    const pedidos: { id: string; key: string; valor: string }[] = [];
    m.forEach((linha, i) => linha.forEach((v, j) => {
      const l = vis[cur.r + i], k = chavesGrade[cur.c + j];
      if (l && k) pedidos.push({ id: l.id, key: k, valor: v });
    }));
    if (m.length > vis.length - cur.r) toast.success("Parte da colagem ficou de fora.", "Não há linhas suficientes abaixo nesta página.");
    gravar(pedidos);
  }

  // ----- linhas e páginas -----
  async function adicionarLinha() {
    const uf = pagina && pagina !== SEM_UF && !pagina.startsWith(PREFIXO_PAGINA) ? pagina : undefined;
    const pag = pagina.startsWith(PREFIXO_PAGINA) ? pagina.slice(PREFIXO_PAGINA.length) : undefined;
    const r = await req("/api/contacts", "POST", { baseId: p.baseId, estado: uf, pagina: pag, regiao: p.regiao || undefined });
    if (!r.ok || !r.dados) { toast.error("Não foi possível adicionar a linha.", r.erro || ""); return; }
    const nova = paraLinha(r.dados);
    setLinhas((ls) => [...ls, nova]);
    if (pag) setCustom((c) => ({ ...c, [nova.id]: { ...(c[nova.id] || {}), [PAGINA_COL]: pag } }));
    rt.broadcastRows({ op: "insert", contacts: [r.dados] });
    setTimeout(() => irPara(vis.length, 0), 50);
  }
  async function criarPagina(nome: string) {
    const t = nome.trim();
    if (!t) return;
    const uf = ufSiglaEstrita(t);
    const r = uf ? await req(`/api/bases/${p.baseId}/abas`, "POST", { uf, regiao: p.regiao || undefined }) : p.pode.admin ? await req(`/api/bases/${p.baseId}/paginas`, "POST", { nome: t }) : { ok: false, erro: "Só o administrador cria página com nome livre. Para estado, use a sigla." };
    if (!r.ok) { toast.error("Não foi possível criar a página.", r.erro || ""); return; }
    const criadas = ((r.dados?.criadas as Record<string, unknown>[]) || []).map(paraLinha);
    setLinhas((ls) => [...ls, ...criadas]);
    const novasAbas = uf ? [...new Set([...abas, uf])] : abas, novasPag = uf ? paginas : [...paginas, t];
    if (!uf) setCustom((c) => { const n = { ...c }; for (const l of criadas) n[l.id] = { ...(n[l.id] || {}), [PAGINA_COL]: t }; return n; });
    setAbas(novasAbas); setPaginas(novasPag);
    rt.broadcastLayout({ abas: [...novasAbas, ...novasPag.map((x) => PREFIXO_PAGINA + x)] });
    if (criadas.length) rt.broadcastRows({ op: "insert", contacts: (r.dados?.criadas as Record<string, unknown>[]) });
    setPagina(uf || PREFIXO_PAGINA + t);
    setModal(null);
    toast.success("Página criada.", uf ? `${uf}: linhas em branco prontas.` : t);
  }
  async function criarColuna(nome: string) {
    const t = nome.trim();
    if (!t) return;
    const nova: CustomCol = { key: `c_${Date.now().toString(36)}`, label: t.slice(0, 60) };
    const r = await req(`/api/bases/${p.baseId}/colunas`, "PUT", { cols: [...colunas, nova] });
    if (!r.ok) { toast.error("Não foi possível criar a coluna.", r.erro || ""); return; }
    const cols = (r.dados?.cols as CustomCol[]) || [...colunas, nova];
    setColunas(cols);
    rt.broadcastLayout({ customCols: cols });
    setModal(null);
    toast.success("Coluna criada.", t);
  }

  // ----- histórico -----
  async function abrirHistorico() {
    setHistorico({ carregando: true, itens: [] });
    const r = await req(`/api/bases/${p.baseId}/historico`, "GET");
    setHistorico({ carregando: false, itens: (r.dados?.itens as NonNullable<typeof historico>["itens"]) || [] });
  }
  async function desfazerEvento(eventoId: string) {
    const r = await req(`/api/bases/${p.baseId}/desfazer`, "POST", { eventoId });
    if (!r.ok) { toast.error("Não foi possível desfazer.", r.erro || ""); return; }
    const rest = r.dados?.restored as { contactId: string; data: Record<string, string | null> } | null;
    if (rest) {
      setLinhas((ls) => ls.map((l) => (l.id === rest.contactId ? { ...l, ...rest.data } : l)));
      rt.broadcast(Object.entries(rest.data).map(([key, v]) => ({ id: rest.contactId, key, value: v ?? "" })));
    }
    toast.success("Alteração desfeita.");
    abrirHistorico();
  }

  // ----- importar / exportar -----
  async function importar(f: File) {
    const fd = new FormData();
    fd.set("file", f); fd.set("mode", "merge");
    if (p.regiao) fd.set("regiao", p.regiao);
    toast.success("Importando…", f.name);
    const r = await fetch(apiPath(`/api/bases/${p.baseId}/import`), { method: "POST", body: fd }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error("Não foi possível importar.", d?.error || ""); return; }
    toast.success("Importação concluída.", `${d.imported ?? 0} linhas novas · ${d.completados ?? 0} completadas.`);
    setTimeout(() => window.location.reload(), 900);
  }
  const linkExportar = () => {
    const u = new URLSearchParams();
    if (pagina.startsWith(PREFIXO_PAGINA)) u.set("pagina", pagina.slice(PREFIXO_PAGINA.length)); else if (pagina) u.set("uf", pagina);
    if (p.regiao) u.set("regiao", p.regiao);
    return apiPath(`/api/bases/${p.baseId}/export${u.size ? `?${u}` : ""}`);
  };

  // ----- visões salvas (neste navegador) -----
  function salvarVisao(n: string) {
    const t = n.trim();
    if (!t) return;
    const l = [...visoes.filter((v) => v.n !== t), { n: t, pagina, q, inc, escrita }];
    setVisoes(l);
    try { localStorage.setItem(`v2:visoes:${p.baseId}`, JSON.stringify({ l })); } catch {}
    toast.success("Visão salva.", t);
  }

  const seta = (k: string) => (ord?.key === k ? (ord.dir === "asc" ? "up" : "down") : "sort");
  // Contadores do menu "Aa": só quando o menu está aberto ou o filtro ligado (eram o maior custo de
  // cada gravação: escrita suspeita em todas as linhas). E por linha, com cache.
  const precisaEscrita = pop === "aa" || escrita !== "todas";
  const nTraco = useMemo(() => (precisaEscrita ? linhas.filter((l) => cache.traco(l, custom[l.id], chavesTexto)).length : 0), [precisaEscrita, cache, linhas, custom, chavesTexto]);
  const nGrafia = useMemo(() => (precisaEscrita ? linhas.filter((l) => cache.grafia(l, custom[l.id], chavesTexto)).length : 0), [precisaEscrita, cache, linhas, custom, chavesTexto]);
  const todasMarcadas = useMemo(() => vis.length > 0 && vis.every((l) => sel.has(l.id)), [vis, sel]);
  const fonte = (12.5 * exib.zoom) / 100;
  const popW = (id: Exclude<Pop, null>, children: ReactNode, dir = false) => (pop === id ? <div className={`${popCls} ${dir ? "right-0" : "left-0"}`} role="dialog">{children}</div> : null);
  const abrir = (x: Exclude<Pop, null>) => setPop(pop === x ? null : x);

  return (
    <div className="-m-6 flex h-[calc(100%+3rem)] min-h-0 flex-col px-[22px] pt-4">
      {pop && <div className="fixed inset-0 z-30" aria-hidden="true" onClick={() => setPop(null)} />}

      {/* barra de ferramentas única */}
      <div role="toolbar" aria-label="Ferramentas da planilha" className="relative z-30 mb-2.5 flex shrink-0 items-center gap-0.5 overflow-x-auto rounded-[12px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-1.5 py-1 [overflow-y:visible]">
        <span title={`${feitas} linhas concluídas`} className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--v2-verde-suave)] px-2.5 text-xs font-semibold text-[var(--v2-verde)]"><I n="check" t={14} />{feitas}</span>
        <button type="button" onClick={proximaVazia} title={`${falta} a preencher: clique para ir à próxima célula que falta`} className="ml-1 inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--v2-ambar-suave)] px-2.5 text-xs font-semibold text-[var(--v2-ambar)] hover:brightness-[.97]"><I n="edit" t={14} />{falta}</button>
        {contVal && (
          <span title={`Validação: ${contVal.sim} sim · ${contVal.nao} não · ${contVal.aValidar} a validar`} className="ml-1 inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-[var(--v2-linha)] px-2.5 text-xs font-semibold text-[var(--v2-texto)]">
            <i className="h-[7px] w-[7px] rounded-full bg-[var(--v2-verde)]" />{contVal.sim}<i className="ml-1 h-[7px] w-[7px] rounded-full bg-[var(--v2-vermelho)]" />{contVal.nao}<i className="ml-1 h-[7px] w-[7px] rounded-full bg-[var(--v2-fraco)]" />{contVal.aValidar}
          </span>
        )}
        <Sep />
        <button type="button" className={tbCls()} disabled={!hist.length} onClick={desfazer} title="Desfazer (Ctrl Z)" aria-label="Desfazer"><I n="undo" /></button>
        <button type="button" className={tbCls()} disabled={!refazer.length} onClick={refazerAcao} title="Refazer (Ctrl Y)" aria-label="Refazer"><I n="redo" /></button>
        <Sep />
        <button type="button" className={tbCls(fmtAtual.b)} onClick={() => formatar({ b: !fmtAtual.b })} title="Negrito" aria-label="Negrito"><b className="text-[14px]">B</b></button>
        <button type="button" className={tbCls(fmtAtual.i)} onClick={() => formatar({ i: !fmtAtual.i })} title="Itálico" aria-label="Itálico"><i className="font-serif text-[14px]">I</i></button>
        <button type="button" className={tbCls(fmtAtual.s)} onClick={() => formatar({ s: !fmtAtual.s })} title="Tachado" aria-label="Tachado"><s className="text-[14px]">S</s></button>
        {(["cor", "bg"] as const).map((x) => (
          <div key={x} className="relative inline-flex">
            <button type="button" className={tbCls()} aria-expanded={pop === x} onClick={() => abrir(x)} title={x === "cor" ? "Cor do texto" : "Cor de preenchimento"} aria-label={x === "cor" ? "Cor do texto" : "Cor de preenchimento"}>
              {x === "cor" ? <span className="inline-flex flex-col items-center leading-none"><b className="text-[14px]">A</b><i className="mt-0.5 block h-[3px] w-3.5 rounded-sm" style={{ background: fmtAtual.color || "var(--v2-tinta)" }} /></span> : <I n="bucket" />}
            </button>
            {popW(x, <>
              <div className={popT}>{x === "cor" ? "Cor do texto" : "Cor de preenchimento"}</div>
              <div className="grid grid-cols-[repeat(7,26px)] gap-1.5">
                {(x === "cor" ? CORES_TX : CORES_BG).map((c) => (
                  <button key={c} type="button" aria-label={c} onClick={() => { formatar(x === "cor" ? { color: c } : { bg: c }); setPop(null); }}
                    className={`grid h-[26px] w-[26px] place-items-center rounded-[7px] border border-[var(--v2-linha)] ${(x === "cor" ? fmtAtual.color : fmtAtual.bg) === c ? "outline outline-2 outline-offset-1 outline-[var(--v2-pri)]" : ""}`}
                    style={{ background: x === "cor" ? "var(--v2-sup)" : c }}>{x === "cor" && <b style={{ color: c }}>A</b>}</button>
                ))}
              </div>
              <div className="mt-2.5 flex justify-end border-t border-[var(--v2-linha)] pt-2.5"><button type="button" className={btnS} onClick={() => { formatar(x === "cor" ? { color: undefined } : { bg: undefined }); setPop(null); }}>Sem cor</button></div>
            </>)}
          </div>
        ))}
        <div className="relative inline-flex">
          <button type="button" className={tbCls()} aria-expanded={pop === "al"} onClick={() => abrir("al")} title="Alinhamento" aria-label="Alinhamento"><I n="alignL" /></button>
          {popW("al", <>
            <div className={popT}>Alinhamento</div>
            <div className="flex gap-1">{([["left", "alignL", "Esquerda"], ["center", "alignC", "Centro"], ["right", "alignR", "Direita"]] as const).map(([v, ic, t]) => <button key={v} type="button" className={tbCls((fmtAtual.align || "left") === v)} title={t} aria-label={t} onClick={() => { formatar({ align: v === "left" ? undefined : v }); setPop(null); }}><I n={ic} t={16} /></button>)}</div>
          </>)}
        </div>
        <Sep />
        <button type="button" className={tbCls(!!mesclaAtual)} onClick={mesclar} title={mesclaAtual ? "Separar células" : "Mesclar células"} aria-label={mesclaAtual ? "Separar células" : "Mesclar células"} aria-pressed={!!mesclaAtual}><I n="merge" /></button>
        <div className="relative inline-flex">
          <button type="button" className={tbCls()} aria-expanded={pop === "cols"} onClick={() => abrir("cols")} title="Colunas ocultas" aria-label="Colunas ocultas"><I n="eyeoff" />{todas.length > visiveis.length && <span>{todas.length - visiveis.length}</span>}</button>
          {popW("cols", <>
            <div className={popT}>Colunas visíveis</div>
            <div className="max-h-[300px] overflow-y-auto">
              {todas.map((c) => <label key={c.key} className="flex cursor-pointer items-center gap-2 px-0.5 py-1.5 text-[13px] text-[var(--v2-texto)]"><input type="checkbox" checked={!ocultas.has(c.key)} onChange={() => alternarColuna(c.key)} />{c.label}</label>)}
            </div>
            <div className="mt-2.5 flex justify-end border-t border-[var(--v2-linha)] pt-2.5"><button type="button" className={btnS} onClick={() => alternarColuna("*")}>Mostrar todas</button></div>
          </>)}
        </div>
        <div className="relative inline-flex">
          <button type="button" className={tbCls()} aria-expanded={pop === "exib"} onClick={() => abrir("exib")} title="Exibição: cores, densidade e zoom" aria-label="Exibição"><I n="sliders" /></button>
          {popW("exib", <>
            <div className={popT}>Cores automáticas</div>
            <label className="flex cursor-pointer items-center justify-between gap-3 py-1 text-[13px] text-[var(--v2-texto)]">Laranja, roxo e cinza nas células<input type="checkbox" checked={exib.cores} onChange={(e) => setExib({ ...exib, cores: e.target.checked })} /></label>
            <div className={`${popT} mt-3`}>Densidade das linhas</div>
            <div className="flex overflow-hidden rounded-[10px] border border-[var(--v2-linha)]">{(["compacta", "normal", "ampla"] as const).map((d) => <button key={d} type="button" onClick={() => setExib({ ...exib, dens: d })} className={`flex-1 border-r border-[var(--v2-linha)] px-3 py-1.5 font-medium capitalize last:border-0 ${exib.dens === d ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)]"}`}>{d}</button>)}</div>
            <div className={`${popT} mt-3`}>Zoom</div>
            <div className="flex overflow-hidden rounded-[10px] border border-[var(--v2-linha)]">{[90, 100, 110, 125].map((z) => <button key={z} type="button" onClick={() => setExib({ ...exib, zoom: z })} className={`flex-1 border-r border-[var(--v2-linha)] px-2 py-1.5 font-medium last:border-0 ${exib.zoom === z ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)]"}`}>{z}%</button>)}</div>
          </>)}
        </div>
        <Sep />
        <div className="relative inline-flex">
          <button type="button" className={tbCls(escrita !== "todas")} aria-expanded={pop === "aa"} onClick={() => abrir("aa")} title="Filtro de escrita: hífen e escrita suspeita" aria-label="Filtro de escrita"><b className="text-[13px] tracking-[-0.02em]">Aa</b>{escrita !== "todas" && <span>{escrita === "traco" ? "Hífen" : "Escrita"}</span>}</button>
          {popW("aa", <>
            <div className={popT}>Filtro de escrita</div>
            {([["todas", "Todas as linhas", linhas.length, ""], ["traco", "Com hífen (não conta)", nTraco, "var(--v2-c-hif-b)"], ["grafia", "Escrita suspeita", nGrafia, "var(--v2-c-gra-b)"]] as const).map(([v, t, n, c]) => (
              <button key={v} type="button" onClick={() => { setEscrita(v); setPop(null); }} className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-left text-[13px] ${escrita === v ? "bg-[var(--v2-sup2)] text-[var(--v2-tinta)]" : "text-[var(--v2-texto)] hover:bg-[var(--v2-sup2)]"}`}>
                <i className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: c || "transparent" }} /><span className="flex-1">{t}</span><span className="text-xs text-[var(--v2-fraco)]">{n}</span>
              </button>
            ))}
          </>)}
        </div>
        <button type="button" className={tbCls(inc)} onClick={() => setInc(!inc)} title="Só incompletas" aria-label="Só incompletas" aria-pressed={inc}><I n="filter" t={16} /></button>
        <div className="relative inline-flex">
          <button type="button" className={tbCls()} aria-expanded={pop === "views"} onClick={() => abrir("views")} title="Visões salvas" aria-label="Visões salvas"><I n="bookmark" t={16} /></button>
          {popW("views", <>
            <div className={popT}>Visões salvas</div>
            {visoes.length === 0 && <p className="py-1 text-[12.5px] text-[var(--v2-fraco)]">Nenhuma visão salva ainda.</p>}
            {visoes.map((v) => <button key={v.n} type="button" onClick={() => { setPagina(v.pagina); setQ(v.q); setInc(v.inc); setEscrita(v.escrita); setPop(null); }} className="flex w-full items-center gap-2 rounded-lg p-2 text-left text-[13px] text-[var(--v2-texto)] hover:bg-[var(--v2-sup2)]"><span className="text-[var(--v2-mudo)]"><I n="bookmark" t={14} /></span>{v.n}</button>)}
            <form className="mt-2.5 flex gap-1.5 border-t border-[var(--v2-linha)] pt-2.5" onSubmit={(e) => { e.preventDefault(); const i = (e.currentTarget.elements.namedItem("n") as HTMLInputElement); salvarVisao(i.value); i.value = ""; }}>
              <input name="n" placeholder="Nome da visão atual" className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-2.5 text-[12.5px] outline-none focus:border-[var(--v2-pri)]" />
              <button type="submit" className={btnP}>Salvar</button>
            </form>
          </>)}
        </div>
        <button type="button" className={tbCls()} onClick={() => setModal("massa")} title="Edição em massa" aria-label="Edição em massa"><I n="layers" t={16} />{sel.size > 0 && <span>{sel.size}</span>}</button>
        <span className="min-w-2 flex-1" />
        <div className="relative inline-flex">
          <button type="button" className={tbCls(!!q)} aria-expanded={pop === "busca"} onClick={() => abrir("busca")} title="Buscar na planilha" aria-label="Buscar na planilha"><I n="search" /></button>
          {popW("busca", <>
            <label className="flex h-9 w-[300px] items-center gap-2 rounded-lg border border-[var(--v2-pri)] bg-[var(--v2-sup)] px-2.5 text-[var(--v2-fraco)]"><I n="search" t={16} /><input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cidade, prefeito, telefone…" aria-label="Buscar na planilha" className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--v2-tinta)] outline-none" /></label>
            <div className="mt-2.5 flex items-center justify-between border-t border-[var(--v2-linha)] pt-2.5"><span className="text-xs text-[var(--v2-mudo)]">{q ? `${vis.length} ${vis.length === 1 ? "linha encontrada" : "linhas encontradas"}` : "Digite para filtrar as linhas"}</span>{q && <button type="button" className={btnS} onClick={() => setQ("")}>Limpar</button>}</div>
          </>, true)}
        </div>
        <Sep />
        <div className="flex shrink-0 items-center" aria-label="Quem está com a planilha aberta">
          {[...rt.peers.filter((x) => x.id !== p.me.id), { id: p.me.id, nome: `${p.me.nome} (você)` }].map((x, i) => <span key={x.id} title={x.nome} className={i ? "-ml-1.5" : ""}><Avatar a={{ userId: x.id, nome: x.nome }} tamanho={26} className="ring-2 ring-[var(--v2-sup)]" /></span>)}
        </div>
        <button type="button" className={`${tbCls()} ml-1`} onClick={abrirHistorico} title="Histórico de alterações" aria-label="Histórico de alterações"><I n="clock" /></button>
        {p.pode.importar && <button type="button" className={tbCls()} onClick={() => arquivo.current?.click()} title="Importar" aria-label="Importar"><I n="upload" /></button>}
        {p.pode.exportar && <a className={tbCls()} href={linkExportar()} title="Exportar" aria-label="Exportar"><I n="download" /></a>}
        <input ref={arquivo} type="file" accept=".csv,.xlsx,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = ""; }} />
      </div>

      {/* grade */}
      <div ref={grade} tabIndex={0} onKeyDown={teclas} onPaste={colar} onCopy={(e) => aoCopiar(e)} onCut={(e) => aoCopiar(e, true)} onScroll={(e) => setTopo(e.currentTarget.scrollTop)} aria-label="Planilha"
        className="min-h-[200px] flex-1 overflow-auto rounded-[12px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-pri-suave)]">
        <table className="v2-grade min-w-[980px] select-none border-separate border-spacing-0" style={{ fontSize: `${fonte.toFixed(2)}px` }}>
          <thead>
            <tr>
              <th className="fx fx0 !text-center"><input type="checkbox" aria-label="Selecionar todas" checked={todasMarcadas} onChange={() => setSel(todasMarcadas ? new Set() : new Set(vis.map((l) => l.id)))} /></th>
              {visiveis.slice(0, nAntes).map((c, i) => <Cab key={c.key} rotulo={c.key === "estado" ? rotulos.estado || "UF" : c.label} seta={seta(c.key)} onOrdenar={() => ordenar(c.key)} classe={fixa(c.key, i)} />)}
              <th>Contato</th>
              {visiveis.slice(nAntes).map((c) => <Cab key={c.key} rotulo={c.label} seta={seta(c.key)} onOrdenar={() => ordenar(c.key)} />)}
              <th className="w-11 !p-1 !text-center">{p.pode.admin && <button type="button" onClick={() => setModal("coluna")} title="Adicionar coluna personalizada" aria-label="Adicionar coluna" className="grid h-6 w-6 place-items-center rounded-[5px] text-[var(--v2-fraco)] hover:bg-[var(--v2-linha)] hover:text-[var(--v2-tinta)]"><I n="plus" t={14} /></button>}</th>
            </tr>
          </thead>
          <tbody>
            {ini > 0 && <tr aria-hidden="true"><td colSpan={chavesGrade.length + 3} style={{ height: ini * alturaLinha, border: 0 }} /></tr>}
            {vis.slice(ini, fim).map((l, i) => {
              const r = ini + i, ok = completa(l);
              const tel = String(l.telefonePrefeitura || "").replace(/\D/g, ""), zap = String(l.whatsapp || "").replace(/\D/g, "");
              return (
                <tr key={l.id} className={`${ok ? "ok" : "todo"} ${cur?.r === r ? "ativa" : ""}`} style={{ height: alturaLinha }}>
                  <td className="ck fx fx0"><input type="checkbox" checked={sel.has(l.id)} aria-label={`Selecionar ${l.cidade || "linha"}`} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} /></td>
                  {chavesGrade.slice(0, nAntes).map((k, c) => celula(l, k, r, c, `${k === "cidade" ? "nm city c" : "nm c !font-medium !text-[var(--v2-mudo)]"} ${fixa(k, c)}`))}
                  <td className="ac">
                    <a className={ibs} href={tel ? `tel:${tel}` : undefined} aria-disabled={!tel} title={tel ? "Ligar" : "Sem telefone"} aria-label="Ligar"><I n="phone" t={15} /></a>
                    <a className={ibs} href={zap ? `https://wa.me/55${zap.replace(/^55/, "")}` : undefined} target="_blank" rel="noreferrer" aria-disabled={!zap} title={zap ? "WhatsApp" : "Sem WhatsApp"} aria-label="WhatsApp"><I n="chat" t={15} /></a>
                    <button type="button" className={ibs} title="Notas" aria-label="Notas" onClick={() => { setCur({ r, c: 0 }); setTimeout(() => window.dispatchEvent(new CustomEvent("planilha:abrir-notas")), 0); }}><I n="note" t={15} /></button>
                  </td>
                  {chavesGrade.slice(nAntes).map((k, j) => celula(l, k, r, j + nAntes, "c"))}
                  <td />
                </tr>
              );
            })}
            {fim < vis.length && <tr aria-hidden="true"><td colSpan={chavesGrade.length + 3} style={{ height: (vis.length - fim) * alturaLinha, border: 0 }} /></tr>}
            {vis.length === 0 && <tr><td colSpan={chavesGrade.length + 3} className="!border-0 py-10 text-center text-[var(--v2-fraco)]">Nenhuma linha com este filtro.</td></tr>}
            <tr><td colSpan={chavesGrade.length + 3} className="!border-0"><button type="button" onClick={adicionarLinha} className="m-1.5 inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-[var(--v2-fraco)] hover:bg-[var(--v2-sup2)] hover:text-[var(--v2-tinta)]"><I n="plus" t={14} />Adicionar linha</button></td></tr>
          </tbody>
        </table>
      </div>
      {menu && (
        <>
          <div className="fixed inset-0 z-50" onMouseDown={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div role="menu" aria-label="Ações da célula" className="fixed z-50 w-[220px] rounded-[12px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-1.5 shadow-[0_12px_40px_rgba(13,33,73,.18)]" style={{ left: menu.x, top: menu.y }}
            onKeyDown={(e) => { if (e.key === "Escape") { setMenu(null); grade.current?.focus(); } }}>
            {([
              ["Copiar", "Ctrl+C", () => copiarFaixa()],
              ["Recortar", "Ctrl+X", () => copiarFaixa().then((ok) => { if (ok) limparFaixa(); })],
              ["Colar", "Ctrl+V", () => colarDoMenu()],
              ["Limpar", "Delete", () => limparFaixa()],
            ] as [string, string, () => void][]).map(([t, atalho, f], i) => (
              <button key={t} type="button" role="menuitem" autoFocus={i === 2} onClick={() => { setMenu(null); grade.current?.focus(); f(); }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] hover:bg-[var(--v2-hover)] ${t === "Limpar" ? "text-[var(--v2-vermelho)]" : "text-[var(--v2-texto)]"}`}>
                {t}<span className="text-[11px] text-[var(--v2-fraco)]">{atalho}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {caixaColar && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(13,33,73,.35)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setCaixaColar(false); }}>
          <form role="dialog" aria-modal="true" aria-label="Colar na planilha" className="w-[min(440px,100%)] rounded-[16px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-5 shadow-2xl"
            onSubmit={(e) => { e.preventDefault(); const t = (e.currentTarget.elements.namedItem("t") as HTMLTextAreaElement).value; setCaixaColar(false); grade.current?.focus(); if (t) colarTexto(t); }}>
            <h2 className="text-[17px] font-semibold text-[var(--v2-tinta)]">Colar na planilha</h2>
            <p className="mb-3 mt-1 text-[13px] text-[var(--v2-mudo)]">Clique com o botão direito na caixa e escolha Colar (ou Ctrl+V). Vai a partir da célula selecionada.</p>
            <textarea name="t" autoFocus rows={4} onPaste={(e) => { const t = e.clipboardData.getData("text/plain"); if (!t) return; e.preventDefault(); setCaixaColar(false); grade.current?.focus(); colarTexto(t); }}
              className="w-full rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-2.5 font-mono text-[12.5px] text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]" />
            <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setCaixaColar(false)} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)]">Cancelar</button><button type="submit" className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">Colar na planilha</button></div>
          </form>
        </div>
      )}
      {msg && <div className="mt-1.5 flex shrink-0 flex-wrap items-center gap-2 text-[12.5px]" role="status">{msg}<button type="button" className="text-[var(--v2-fraco)] hover:text-[var(--v2-tinta)]" aria-label="Fechar aviso" onClick={() => setMsg(null)}><I n="x" t={14} /></button></div>}

      {/* rodapé: páginas e legenda */}
      <div className="-mx-[22px] mt-2 flex h-10 shrink-0 items-center gap-3 overflow-x-auto whitespace-nowrap border-t border-[var(--v2-linha)] bg-[var(--v2-sup)] px-[22px]">
        <div role="tablist" aria-label="Páginas da planilha" className="flex gap-0.5">
          {rodape.map((x) => (
            <button key={x.chave || "todas"} type="button" role="tab" aria-selected={pagina === x.chave} onClick={() => { setPagina(x.chave); setCur(null); setMsg(null); }}
              className={`inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[12.5px] ${pagina === x.chave ? "bg-[var(--v2-pri-suave)] font-semibold text-[var(--v2-tinta)]" : "font-medium text-[var(--v2-mudo)] hover:bg-[var(--v2-sup2)] hover:text-[var(--v2-tinta)]"}`}>
              {x.nome}<span className={`text-[11.5px] font-medium ${pagina === x.chave ? "text-[var(--v2-mudo)]" : "text-[var(--v2-fraco)]"}`}>{x.n}</span>
            </button>
          ))}
          <button type="button" onClick={() => setModal("pagina")} title="Adicionar página (nome livre ou estado)" aria-label="Adicionar página" className="inline-flex h-7 items-center rounded-[7px] px-[7px] text-[var(--v2-fraco)] hover:bg-[var(--v2-sup2)] hover:text-[var(--v2-tinta)]"><I n="plus" t={14} /></button>
        </div>
        <div className="ml-auto flex gap-3.5 text-[11.5px] text-[var(--v2-fraco)]">
          <span title="Só traços: não conta como preenchido"><i className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-[var(--v2-c-hif-b)]" />Só traços</span>
          <span title="Escrita suspeita: só avisa"><i className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-[var(--v2-c-gra-b)]" />Escrita</span>
          <span title="Não possui: conta como preenchido"><i className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-[var(--v2-fraco)]" />Não possui</span>
        </div>
      </div>

      {historico && (
        <aside aria-label="Histórico de alterações" className="fixed bottom-0 right-0 top-0 z-50 flex w-[min(400px,94vw)] flex-col border-l border-[var(--v2-linha)] bg-[var(--v2-sup)] shadow-2xl">
          <header className="flex items-center gap-3 border-b border-[var(--v2-linha)] px-[18px] py-3.5">
            <div className="flex-1"><b className="text-[var(--v2-tinta)]">Histórico de alterações</b><div className="text-xs text-[var(--v2-fraco)]">Quem mudou o quê, nesta planilha</div></div>
            <button type="button" className={btnS} onClick={() => setHistorico(null)}>Fechar</button>
          </header>
          <div className="flex-1 overflow-y-auto px-[18px] py-2">
            {historico.carregando ? <p className="py-8 text-center text-[var(--v2-fraco)]">Carregando…</p> : historico.itens.length === 0 ? <p className="py-8 text-center text-[var(--v2-fraco)]">Nenhuma alteração recente.</p> : historico.itens.map((h) => (
              <div key={h.eventoId} className="border-b border-[var(--v2-linha)] py-2.5 last:border-0">
                <small className="text-[var(--v2-fraco)]">{h.por ? `${h.por} · ` : ""}{new Date(h.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small>
                <b className="block text-[var(--v2-tinta)]">{h.cidade || "Linha"}{h.estado ? ` (${h.estado})` : ""} · {h.campo}</b>
                <div className="mt-0.5 text-[12.5px]"><s className="text-[var(--v2-fraco)]">{h.de || "vazio"}</s> → <b>{h.para || "vazio"}</b></div>
                {p.pode.importar && <button type="button" className={`${btnS} mt-1.5`} onClick={() => desfazerEvento(h.eventoId)}><I n="undo" t={14} />Desfazer</button>}
              </div>
            ))}
          </div>
        </aside>
      )}

      {modal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(13,33,73,.35)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div role="dialog" aria-modal="true" className="w-[min(460px,100%)] rounded-[16px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-5 shadow-2xl">
            {modal === "massa" && <EdicaoMassa colunas={visiveis.filter((c) => c.key !== "estado" && !colDe(c.key)?.tipo).map((c) => ({ key: c.key, label: c.label }))} alvo={sel.size ? linhas.filter((l) => sel.has(l.id)) : vis} marcadas={sel.size} val={val} onFechar={() => setModal(null)} onAplicar={(k, v, ls) => { gravar(ls.map((l) => ({ id: l.id, key: k, valor: v }))); setModal(null); toast.success(`${ls.length} ${ls.length === 1 ? "célula alterada" : "células alteradas"}.`, "Use Desfazer se precisar voltar."); }} />}
            {modal === "coluna" && <Pergunta titulo="Nova coluna" sub="A coluna aparece para toda a equipe, no fim da planilha." rotulo="Nome da coluna" exemplo="Ex.: Secretário de Saúde" acao="Criar coluna" onFechar={() => setModal(null)} onOk={criarColuna} />}
            {modal === "pagina" && <Pergunta titulo="Nova página" sub={p.pode.admin ? "Use a sigla de um estado (ex.: BA) ou dê um nome livre." : "Use a sigla de um estado (ex.: BA)."} rotulo="Estado ou nome" exemplo="Ex.: PE" acao="Criar página" onFechar={() => setModal(null)} onOk={criarPagina} />}
          </div>
        </div>
      )}
    </div>
  );

  // Só ficam presas na rolagem as posições para as quais há largura fixa (Cidade em 1º, UF logo depois).
  function fixa(k: string, i: number) {
    return i === 0 && k === "cidade" ? "fx fx1" : i === 1 && k === "estado" && chavesGrade[0] === "cidade" ? "fx fx2" : "";
  }

  function celula(l: Linha, k: string, r: number, c: number, base: string) {
    if (desenho.coberta.has(`${r}:${c}`)) return null;
    const span = desenho.ancora.get(`${r}:${c}`);
    const v = val(l, k), f = fmt[l.id]?.[k] || {}, ehCur = cur?.r === r && cur?.c === c, col = colDe(k);
    const cls = exib.cores ? classeCelula(v, exigidasSet.has(k) && !vazia(l), escrita === "grafia") : "";
    const estilo: React.CSSProperties = { fontWeight: f.b ? 700 : undefined, fontStyle: f.i ? "italic" : undefined, textDecoration: f.s ? "line-through" : undefined, color: f.color || (k === "telefonePrefeitura" && l.status === "telefone_incorreto" ? "var(--v2-ambar)" : undefined), background: f.bg, textAlign: f.align };
    const cor = col?.tipo === "lista" && v ? corDaOpcao(col.opcoes, v) : null;
    return (
      <td key={k} data-rc={`${r}:${c}`} className={`${base} ${cls} ${ehCur ? "sel" : ""} ${sel.has(l.id) || (naFaixa(r, c) && !!ext) ? "marc" : ""} ${span ? "mescla" : ""}`} style={estilo} title={dicaCelula(v) || undefined}
        rowSpan={span?.rs} colSpan={span?.cs}
        onMouseDown={(e) => {
          if (e.button === 2) { if (!naFaixa(r, c)) { if (editRef.current) terminar(true); setCur({ r, c }); setExt(null); } return; }
          if (e.shiftKey && cur) { e.preventDefault(); setExt({ r, c }); return; }
          arrastando.current = true;
          if (!ehCur) { if (editRef.current) terminar(true); setCur({ r, c }); }
          setExt(null);
        }}
        onContextMenu={(e) => { if (editRef.current) return; e.preventDefault(); setMenu({ x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 220) }); }}
        onMouseEnter={() => { if (arrastando.current && cur && !editRef.current && (cur.r !== r || cur.c !== c)) setExt({ r, c }); }}
        onDoubleClick={() => comecar()}>
        {ehCur && edit ? (
          col?.tipo === "lista" ? (
            <select autoFocus value={edit.valor} onChange={(e) => mudarEdit({ valor: e.target.value })} onBlur={() => terminar(true)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); terminar(true, "baixo"); } if (e.key === "Escape") terminar(false); }}
              className="absolute inset-0 h-full w-full border-0 bg-[var(--v2-sup)] px-2 text-[var(--v2-tinta)] outline outline-2 -outline-offset-2 outline-[var(--v2-pri)]">
              <option value="">—</option>{col.opcoes?.map((o) => <option key={o.valor} value={o.valor}>{o.valor}</option>)}
            </select>
          ) : (
            <input autoFocus defaultValue={edit.valor} onChange={(e) => { editRef.current = { valor: e.target.value }; }} onBlur={() => terminar(true)} aria-label="Editar célula"
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); terminar(true, "baixo"); }
                else if (e.key === "Tab") { e.preventDefault(); terminar(true, "direita"); }
                else if (e.key === "Escape") { e.preventDefault(); terminar(false); }
              }}
              className="absolute inset-0 h-full w-full border-0 bg-[var(--v2-sup)] px-2.5 text-[var(--v2-tinta)] outline outline-2 -outline-offset-2 outline-[var(--v2-pri)]" />
          )
        ) : cor ? (
          <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${CORES_LISTA[cor].chip}`}>{v}</span>
        ) : v === NAO_POSSUI ? "Não possui" : v}
      </td>
    );
  }
}

const ibs = "relative inline-grid h-[26px] w-[26px] place-items-center rounded-[7px] border border-transparent align-middle text-[var(--v2-mudo)] hover:border-[var(--v2-linha)] hover:bg-[var(--v2-sup2)] hover:text-[var(--v2-tinta)] aria-disabled:pointer-events-none aria-disabled:opacity-35";

function Cab({ rotulo, seta, onOrdenar, classe }: { rotulo: string; seta: string; onOrdenar: () => void; classe?: string }) {
  return (
    <th className={classe}>
      <div className="flex items-center justify-between gap-1.5">
        <span className="truncate">{rotulo}</span>
        <button type="button" onClick={onOrdenar} title={`Classificar ${seta === "up" ? "Z→A" : "A→Z"}`} aria-label={`Classificar ${rotulo}`} className={`grid place-items-center rounded-[5px] p-[3px] hover:bg-[var(--v2-linha)] hover:text-[var(--v2-tinta)] ${seta === "sort" ? "text-[var(--v2-fraco)]" : "bg-[var(--v2-linha)] text-[var(--v2-tinta)]"}`}><I n={seta} t={13} /></button>
      </div>
    </th>
  );
}

function Pergunta({ titulo, sub, rotulo, exemplo, acao, onOk, onFechar }: { titulo: string; sub: string; rotulo: string; exemplo: string; acao: string; onOk: (v: string) => void; onFechar: () => void }) {
  const [v, setV] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onOk(v); }}>
      <h2 className="text-[17px] font-semibold text-[var(--v2-tinta)]">{titulo}</h2>
      <p className="mb-3.5 mt-1 text-[13px] text-[var(--v2-mudo)]">{sub}</p>
      <label className="grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">{rotulo}<input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={exemplo} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[13.5px] text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]" /></label>
      <div className="mt-4 flex justify-end gap-2"><button type="button" className={btnS} onClick={onFechar}>Cancelar</button><button type="submit" className={btnP} disabled={!v.trim()}>{acao}</button></div>
    </form>
  );
}

function EdicaoMassa({ colunas, alvo, marcadas, val, onAplicar, onFechar }: { colunas: { key: string; label: string }[]; alvo: Linha[]; marcadas: number; val: (l: Linha, k: string) => string; onAplicar: (k: string, v: string, ls: Linha[]) => void; onFechar: () => void }) {
  const [k, setK] = useState((colunas.find((c) => c.key === "telefonePrefeitura") || colunas.find((c) => c.key !== "cidade") || colunas[0])?.key || "");
  const [v, setV] = useState(NAO_POSSUI);
  const mudam = alvo.filter((l) => !valorConta(val(l, k)));
  const nomeL = (l: Linha) => String(l.cidade || "Linha sem cidade");
  return (
    <div>
      <h2 className="text-[17px] font-semibold text-[var(--v2-tinta)]">Edição em massa</h2>
      <p className="mb-3.5 mt-1 text-[13px] text-[var(--v2-mudo)]">{marcadas ? `${marcadas} linhas selecionadas` : "Nenhuma linha marcada: vale para as linhas filtradas"}. Veja a prévia antes de aplicar.</p>
      <label className="mb-3 grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Campo
        <select value={k} onChange={(e) => setK(e.target.value)} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-2.5 text-[13.5px] text-[var(--v2-texto)]">{colunas.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
      </label>
      <label className="mb-3 grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Preencher vazias com
        <input value={v} onChange={(e) => setV(e.target.value)} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[13.5px] text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]" />
      </label>
      <div className="rounded-[12px] bg-[var(--v2-sup2)] p-3">
        <b className="text-[var(--v2-tinta)]">{mudam.length} {mudam.length === 1 ? "célula muda" : "células mudam"}</b>
        {mudam.slice(0, 4).map((l) => <div key={l.id} className="flex items-center gap-2 py-1 text-[12.5px]"><span className="flex-1 truncate">{nomeL(l)}</span><span className="text-[var(--v2-fraco)]">{val(l, k) || "vazio"}</span>→<b>{v || "vazio"}</b></div>)}
        {mudam.length > 4 && <small className="text-[var(--v2-mudo)]">e mais {mudam.length - 4}</small>}
      </div>
      <div className="mt-4 flex justify-end gap-2"><button type="button" className={btnS} onClick={onFechar}>Cancelar</button><button type="button" className={btnP} disabled={!mudam.length || !v.trim()} onClick={() => onAplicar(k, v, mudam)}>Aplicar</button></div>
    </div>
  );
}

function paraLinha(c: Record<string, unknown>): Linha {
  const l: Linha = { id: String(c.id), status: (c.status as string) ?? null };
  for (const k of CONTACT_FIELD_KEYS) l[k] = (c[k] as string | null) ?? null;
  return l;
}
