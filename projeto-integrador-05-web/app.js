/* ═══════════════════════════════════════════════════════════
   TRYEASE WEB — app.js
   Conversão fiel do App.js (React Native / Expo) para Web.

   SUBSTITUIÇÕES DE PLATAFORMA (RN → Web):
   ─────────────────────────────────────────────────────────
   • AsyncStorage              → window.localStorage (mesma API de
                                  chave/valor, persistente, síncrona
                                  o suficiente para nosso uso)
   • expo-crypto (SHA-256)      → window.crypto.subtle.digest (Web
                                  Crypto API nativa do navegador)
   • @expo/vector-icons         → Ionicons (web component oficial,
                                  mesmo catálogo de nomes de ícone:
                                  "home", "sparkles", "trending-up"…)
   • Animated (RN)              → CSS transitions / keyframes
   • View/Text/TouchableOpacity → div/span/button com classes CSS
   • React Navigation (tabs)    → navbar fixa no topo (desktop) +
                                  bottom tab bar (mobile), ambas
                                  controladas por estado React simples
   • SafeAreaProvider           → não necessário na web (sem notch)
   • Share API (RN)             → download de arquivo .csv via Blob
   ═══════════════════════════════════════════════════════════ */

const { useState, useEffect, useContext, createContext, useCallback,
        useRef, useMemo, Component, Fragment } = React;

/* ═══════════════════════════════════════════════════════════
   UTILITÁRIOS — idênticos em comportamento ao arquivo original
   ═══════════════════════════════════════════════════════════ */

const safeNum = (v) => {
  const n = Number(v);
  return isNaN(n) || !isFinite(n) ? 0 : n;
};

const safeParseJSON = (str, fallback = null) => {
  if (!str) return fallback;
  try { return JSON.parse(str); }
  catch { return fallback; }
};

const fmt = (v) => {
  const n = safeNum(v);
  try {
    return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    return `R$ ${n.toFixed(2).replace('.', ',')}`;
  }
};

const fmtDate = (d) => {
  try {
    if (!d || typeof d !== 'string') return '—';
    const dt = new Date(d + 'T12:00:00');
    if (isNaN(dt.getTime())) return '—';
    return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return '—'; }
};

const parseMoney = (s) => {
  const digits = String(s || '').replace(/\D/g, '');
  if (!digits) return 0;
  const n = parseInt(digits, 10) / 100;
  return isNaN(n) ? 0 : n;
};

const maskMoney = (s) => {
  const digits = String(s || '').replace(/\D/g, '');
  if (!digits) return '';
  try {
    return 'R$ ' + (parseInt(digits, 10) / 100).toLocaleString('pt-BR', {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    });
  } catch { return ''; }
};

const greeting = () => {
  try {
    const h = new Date().getHours();
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
  } catch { return 'Olá'; }
};

const generateId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const getTodayISO = () => {
  try { return new Date().toISOString().split('T')[0]; }
  catch { return '2024-01-01'; }
};

const getDateByOption = (opt, custom) => {
  if (opt === 'custom') return custom || getTodayISO();
  try {
    const d = new Date();
    if (opt === 'ontem') d.setDate(d.getDate() - 1);
    return d.toISOString().split('T')[0];
  } catch { return getTodayISO(); }
};

/* debounce simples para evitar duplo-clique/duplo-submit */
const useDebounce = (fn, delay = 600) => {
  const blocked = useRef(false);
  return useCallback((...args) => {
    if (blocked.current) return;
    blocked.current = true;
    fn(...args);
    setTimeout(() => { blocked.current = false; }, delay);
  }, [fn, delay]);
};

/* ─── Hash de senha: Web Crypto API (substitui expo-crypto) ─── */
const hashPassword = async (password) => {
  const enc = new TextEncoder().encode(password + 'tryease_salt_v1');
  const buf = await window.crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
};

/* ─── "AsyncStorage" via localStorage (mesma assinatura usada no app) ─── */
const Storage = {
  getItem: async (k) => { try { return window.localStorage.getItem(k); } catch { return null; } },
  setItem: async (k, v) => { try { window.localStorage.setItem(k, v); } catch {} },
  removeItem: async (k) => { try { window.localStorage.removeItem(k); } catch {} },
};

/* ═══════════════════════════════════════════════════════════
   CATEGORIAS
   ═══════════════════════════════════════════════════════════ */

const CATEGORIES = [
  { k: '50', label: 'Necessidades (50%)', icon: 'home' },
  { k: '30', label: 'Desejos (30%)', icon: 'sparkles' },
  { k: '20', label: 'Economia (20%)', icon: 'trending-up' },
];

const VALID_CATS = ['50', '30', '20'];

/* ═══════════════════════════════════════════════════════════
   VALIDAÇÃO / SANITIZAÇÃO DE TRANSAÇÃO
   ═══════════════════════════════════════════════════════════ */

const sanitizeTransaction = (t) => {
  if (!t || typeof t !== 'object') return null;
  const type = t.type === 'income' ? 'income' : 'expense';
  return {
    id: String(t.id || generateId()),
    title: String(t.title || 'Sem título').slice(0, 100),
    amount: safeNum(t.amount),
    type,
    category: VALID_CATS.includes(t.category) ? t.category : '50',
    incomeCategory: VALID_CATS.includes(t.incomeCategory) ? t.incomeCategory : '50',
    distribuida: Boolean(t.distribuida),
    date: (typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date)) ? t.date : getTodayISO(),
    createdAt: t.createdAt || new Date().toISOString(),
  };
};

const sanitizeTransactions = (arr) =>
  Array.isArray(arr) ? arr.map(sanitizeTransaction).filter(Boolean) : [];

/* ═══════════════════════════════════════════════════════════
   LÓGICA FINANCEIRA — núcleo do método 50·30·20
   (mantida 1:1 com o código React Native original)
   ═══════════════════════════════════════════════════════════ */

function calcStats(transactions) {
  let totalIncome = 0, totalExpense = 0, cat50 = 0, cat30 = 0, cat20 = 0;
  const incomeByCat = { '50': 0, '30': 0, '20': 0 };

  for (const t of transactions) {
    const v = safeNum(t.amount);
    if (t.type === 'income') {
      totalIncome += v;
      if (t.distribuida) {
        incomeByCat['50'] += v * 0.5;
        incomeByCat['30'] += v * 0.3;
        incomeByCat['20'] += v * 0.2;
      } else {
        const k = VALID_CATS.includes(t.incomeCategory) ? t.incomeCategory : '50';
        incomeByCat[k] += v;
      }
    } else {
      totalExpense += v;
      if (t.distribuida) {
        cat50 += v * 0.5;
        cat30 += v * 0.3;
        cat20 += v * 0.2;
      } else if (t.category === '50') cat50 += v;
      else if (t.category === '30') cat30 += v;
      else if (t.category === '20') cat20 += v;
    }
  }

  return {
    totalIncome, totalExpense, balance: totalIncome - totalExpense,
    cat50, cat30, cat20,
    ideal50: totalIncome * 0.5, ideal30: totalIncome * 0.3, ideal20: totalIncome * 0.2,
    distrib50: totalIncome * 0.5, distrib30: totalIncome * 0.3, distrib20: totalIncome * 0.2,
    incomeByCat: {
      '50': safeNum(incomeByCat['50']),
      '30': safeNum(incomeByCat['30']),
      '20': safeNum(incomeByCat['20']),
    },
  };
}

function calcRanking(stats) {
  const { totalIncome, totalExpense, cat50, cat30, cat20, balance } = stats;

  if (!totalIncome || totalIncome <= 0) return {
    level: 'sem_dados', label: 'Sem dados', emoji: '📊',
    adherence: 0, savingRate: 0,
    description: 'Adicione receitas para ver seu ranking financeiro',
  };

  if (!totalExpense || totalExpense <= 0) return {
    level: 'sem_dados', label: 'Sem dados', emoji: '📊',
    adherence: 0, savingRate: 100,
    description: 'Registre suas despesas (Necessidades, Desejos, Economia) para calcular sua aderência ao método 50·30·20',
  };

  const cat50Pct = (cat50 / totalIncome) * 100;
  const cat30Pct = (cat30 / totalIncome) * 100;
  const impliedSavings = Math.max(0, safeNum(balance));
  const cat20Effective = cat20 + impliedSavings;
  const cat20Pct = (cat20Effective / totalIncome) * 100;

  const over50Frac = Math.max(0, cat50Pct - 50) / 50;
  const over30Frac = Math.max(0, cat30Pct - 30) / 70;
  const under20Frac = Math.max(0, 20 - cat20Pct) / 20;
  const penalty = ((over50Frac + over30Frac + under20Frac) / 3) * 100;
  let adherence = Math.round(Math.max(0, Math.min(100, 100 - penalty)));

  const savingRate = totalIncome > 0 ? (balance / totalIncome) * 100 : 0;

  if (balance < 0) adherence = Math.min(adherence, 40);

  const deviations = [
    { label: 'Necessidades', real: cat50Pct, ideal: 50 },
    { label: 'Desejos', real: cat30Pct, ideal: 30 },
    { label: 'Economia (inclui saldo não gasto)', real: cat20Pct, ideal: 20 },
  ].map(d => `${d.label}: ${d.real.toFixed(1)}% (meta ${d.ideal}%)`).join(' · ');

  if (adherence >= 85) return {
    level: 'elite', label: 'Elite', emoji: '🏆', adherence, savingRate,
    description: `Excelente! Você segue o método 50·30·20 com ${adherence}% de aderência. ${deviations}`,
  };
  if (adherence >= 55) return {
    level: 'equilibrado', label: 'Equilibrado', emoji: '⚖️', adherence, savingRate,
    description: `Você está no caminho certo (${adherence}% de aderência). ${deviations}`,
  };
  return {
    level: 'descontrolado', label: 'Descontrolado', emoji: '⚠️', adherence, savingRate,
    description: `Seus gastos se desviam muito das metas (${adherence}% de aderência). ${deviations}`,
  };
}

function calcAdherenceByMonth(transactions) {
  const byMonth = {};
  for (const t of transactions) {
    const date = t.date || getTodayISO();
    if (!/^\d{4}-\d{2}/.test(date)) continue;
    const month = date.substring(0, 7);
    if (!byMonth[month]) byMonth[month] = { income: 0, cat50: 0, cat30: 0, cat20: 0 };
    const v = safeNum(t.amount);
    if (t.type === 'income') byMonth[month].income += v;
    else {
      if (t.distribuida) {
        byMonth[month].cat50 += v * 0.5;
        byMonth[month].cat30 += v * 0.3;
        byMonth[month].cat20 += v * 0.2;
      } else if (t.category === '50') byMonth[month].cat50 += v;
      else if (t.category === '30') byMonth[month].cat30 += v;
      else if (t.category === '20') byMonth[month].cat20 += v;
    }
  }
  return Object.entries(byMonth)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, { income, cat50, cat30, cat20 }]) => {
      const expense = cat50 + cat30 + cat20;
      if (!income || income <= 0 || !expense || expense <= 0) return {
        month, adherence: 0, cat50Pct: 0, cat30Pct: 0, cat20Pct: 0,
        income: income || 0, expense,
      };
      const cat50Pct = (cat50 / income) * 100;
      const cat30Pct = (cat30 / income) * 100;
      const balance = income - expense;
      const cat20Effective = cat20 + Math.max(0, balance);
      const cat20Pct = (cat20Effective / income) * 100;

      const over50Frac = Math.max(0, cat50Pct - 50) / 50;
      const over30Frac = Math.max(0, cat30Pct - 30) / 70;
      const under20Frac = Math.max(0, 20 - cat20Pct) / 20;
      const penalty = ((over50Frac + over30Frac + under20Frac) / 3) * 100;

      return {
        month,
        adherence: Math.round(Math.max(0, Math.min(100, 100 - penalty))),
        cat50Pct, cat30Pct, cat20Pct,
        income, expense,
      };
    });
}

const MONTH_LABELS_FULL = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho',
                           'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const MONTH_LABELS_SHORT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

const getMonthLabel = (s) => {
  try {
    if (!s || typeof s !== 'string') return '?';
    const parts = s.split('-');
    if (parts.length < 2) return '?';
    const mIdx = parseInt(parts[1], 10) - 1;
    if (mIdx < 0 || mIdx > 11) return '?';
    return `${MONTH_LABELS_SHORT[mIdx]}/${String(parts[0]).slice(2)}`;
  } catch { return '?'; }
};

function calcMonthlyByYear(transactions, year) {
  const result = Array.from({ length: 12 }, (_, i) => {
    const m = String(i + 1).padStart(2, '0');
    return { month: `${year}-${m}`, monthLabel: MONTH_LABELS_SHORT[i],
             income: 0, expense: 0, balance: 0, hasData: false };
  });
  for (const t of transactions) {
    const txDate = t.date || getTodayISO();
    if (txDate.substring(0, 4) !== String(year)) continue;
    const txMonth = parseInt(txDate.substring(5, 7), 10) - 1;
    if (txMonth < 0 || txMonth > 11 || isNaN(txMonth)) continue;
    const v = safeNum(t.amount);
    if (t.type === 'income') { result[txMonth].income += v; result[txMonth].hasData = true; }
    else { result[txMonth].expense += v; result[txMonth].hasData = true; }
  }
  result.forEach(m => { m.balance = m.income - m.expense; });
  return result;
}

function getAvailableYears(transactions) {
  const years = new Set([new Date().getFullYear()]);
  for (const t of transactions) {
    const y = parseInt((t.date || '').substring(0, 4), 10);
    if (!isNaN(y) && y > 2000 && y < 2100) years.add(y);
  }
  return [...years].sort((a, b) => b - a);
}

function exportCSV(transactions) {
  const header = 'ID,Título,Tipo,Valor,Categoria,Data,Criado em\n';
  const rows = transactions.map(t =>
    [
      t.id,
      `"${(t.title || '').replace(/"/g, '""')}"`,
      t.type === 'income' ? 'Receita' : 'Despesa',
      safeNum(t.amount).toFixed(2).replace('.', ','),
      t.distribuida ? 'Distribuída' : (t.type === 'income' ? t.incomeCategory : t.category),
      t.date || '',
      (t.createdAt || '').replace('T', ' ').slice(0, 19),
    ].join(',')
  ).join('\n');
  return header + rows;
}

/* download de arquivo no navegador — substitui Share.share() do RN */
function downloadCSV(csvString, filename = 'tryease_export.csv') {
  const blob = new Blob(['\uFEFF' + csvString], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ═══════════════════════════════════════════════════════════
   CONTEXTO GLOBAL — equivalente ao AppProvider/AppContext do RN
   ═══════════════════════════════════════════════════════════ */

const AppContext = createContext(null);
const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider');
  return ctx;
};

function AppProvider({ children }) {
  const [theme, setTheme] = useState('dark');
  const [user, setUser] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const [toastShow, setToastShow] = useState(false);
  const toastTimer = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // aplica o atributo data-theme no <html> para as variáveis CSS
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    (async () => {
      try {
        const [savedTheme, savedUser] = await Promise.all([
          Storage.getItem('te_theme'),
          Storage.getItem('te_currentUser'),
        ]);
        if (savedTheme && (savedTheme === 'dark' || savedTheme === 'light') && mountedRef.current) {
          setTheme(savedTheme);
        }
        if (savedUser) {
          const u = safeParseJSON(savedUser, null);
          if (u?.id && u?.email) {
            if (mountedRef.current) setUser(u);
            const savedTx = await Storage.getItem(`te_tx_${u.id}`);
            const txArr = sanitizeTransactions(safeParseJSON(savedTx, []));
            if (mountedRef.current) setTransactions(txArr);
          }
        }
      } catch (e) {
        console.warn('[TryEase] initApp error:', e);
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    })();
  }, []);

  const showToast = useCallback((msg, type = 'info') => {
    if (!mountedRef.current) return;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ msg: String(msg), type });
    requestAnimationFrame(() => setToastShow(true));
    toastTimer.current = setTimeout(() => {
      if (mountedRef.current) {
        setToastShow(false);
        setTimeout(() => { if (mountedRef.current) setToast(null); }, 300);
      }
    }, 2700);
  }, []);

  const saveTx = useCallback(async (updated, userId) => {
    const uid = userId || user?.id;
    if (!mountedRef.current) return;
    setTransactions(updated);
    if (!uid) return;
    try {
      await Storage.setItem(`te_tx_${uid}`, JSON.stringify(updated));
    } catch {
      showToast('Erro ao salvar dados.', 'error');
    }
  }, [user, showToast]);

  const toggleTheme = useCallback(async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    if (mountedRef.current) setTheme(next);
    try { await Storage.setItem('te_theme', next); }
    catch (e) { console.warn('[TryEase] toggleTheme error:', e); }
  }, [theme]);

  const login = useCallback(async (email, password) => {
    const hashedInput = await hashPassword(password);
    const raw = await Storage.getItem(`te_user_${email.toLowerCase().trim()}`);
    if (!raw) throw new Error('Email ou senha incorretos.');
    const found = safeParseJSON(raw, null);
    if (!found || found.passwordHash !== hashedInput) throw new Error('Email ou senha incorretos.');
    const userPublic = { id: found.id, name: found.name, email: found.email, createdAt: found.createdAt };
    if (mountedRef.current) setUser(userPublic);
    await Storage.setItem('te_currentUser', JSON.stringify(userPublic));
    const rawTx = await Storage.getItem(`te_tx_${found.id}`);
    const txArr = sanitizeTransactions(safeParseJSON(rawTx, []));
    if (mountedRef.current) setTransactions(txArr);
  }, []);

  const register = useCallback(async (name, email, password) => {
    const emailKey = `te_user_${email.toLowerCase().trim()}`;
    const existing = await Storage.getItem(emailKey);
    if (existing) throw new Error('Este email já está cadastrado.');
    const passwordHash = await hashPassword(password);
    const newUser = {
      id: generateId(),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    await Storage.setItem(emailKey, JSON.stringify(newUser));
    const userPublic = { id: newUser.id, name: newUser.name, email: newUser.email, createdAt: newUser.createdAt };
    if (mountedRef.current) { setUser(userPublic); setTransactions([]); }
    await Storage.setItem('te_currentUser', JSON.stringify(userPublic));
  }, []);

  const recoverPassword = useCallback(async (email, newPassword) => {
    const emailKey = `te_user_${email.toLowerCase().trim()}`;
    const raw = await Storage.getItem(emailKey);
    if (!raw) throw new Error('Email não encontrado.');
    const found = safeParseJSON(raw, null);
    if (!found) throw new Error('Email não encontrado.');
    const passwordHash = await hashPassword(newPassword);
    const updated = { ...found, passwordHash };
    await Storage.setItem(emailKey, JSON.stringify(updated));
    showToast('Senha atualizada com sucesso!', 'success');
  }, [showToast]);

  const logout = useCallback(async () => {
    if (mountedRef.current) { setUser(null); setTransactions([]); }
    try { await Storage.removeItem('te_currentUser'); }
    catch (e) { console.warn('[TryEase] logout error:', e); }
  }, []);

  const addTransaction = useCallback(async (tx) => {
    const newTx = sanitizeTransaction({ ...tx, id: generateId(), createdAt: new Date().toISOString() });
    if (!newTx) { showToast('Erro ao adicionar transação.', 'error'); return; }
    await saveTx([newTx, ...transactions]);
    showToast('Transação adicionada!', 'success');
  }, [transactions, saveTx, showToast]);

  const editTransaction = useCallback(async (id, changes) => {
    const idx = transactions.findIndex(t => t.id === id);
    if (idx === -1) { showToast('Transação não encontrada.', 'error'); return; }
    const updated = [...transactions];
    updated[idx] = sanitizeTransaction({ ...updated[idx], ...changes });
    await saveTx(updated);
    showToast('Transação atualizada!', 'success');
  }, [transactions, saveTx, showToast]);

  const removeTransaction = useCallback(async (id) => {
    await saveTx(transactions.filter(t => t.id !== id));
    showToast('Transação removida.', 'info');
  }, [transactions, saveTx, showToast]);

  const stats = useMemo(() => calcStats(transactions), [transactions]);
  const ranking = useMemo(() => calcRanking(stats), [stats]);
  const adherenceData = useMemo(() => calcAdherenceByMonth(transactions), [transactions]);

  // cores resolvidas via CSS var() têm que ser lidas em JS apenas quando
  // necessário para inline-styles dinâmicos (ex: progress bar width);
  // a maior parte do visual é resolvida puramente pelo CSS com var(--x).
  const C = useThemeColors(theme);

  return (
    <AppContext.Provider value={{
      C, theme, toggleTheme,
      user, login, register, recoverPassword, logout,
      transactions, addTransaction, editTransaction, removeTransaction,
      stats, ranking, adherenceData, showToast, loading,
    }}>
      {children}
      {toast && (
        <div
          className={`te-toast ${toastShow ? 'show' : ''}`}
          style={{ backgroundColor: toast.type === 'success' ? C.income : toast.type === 'error' ? C.expense : C.primary }}
          role="alert"
          aria-live="polite"
        >
          {toast.msg}
        </div>
      )}
    </AppContext.Provider>
  );
}

/* Espelha THEMES{dark,light} do RN em valores JS puros, para os poucos
   casos em que precisamos da cor (não apenas via CSS var()) — ex:
   estilos calculados dinamicamente (largura de barra, cor condicional). */
const THEMES_JS = {
  dark: {
    bg:'#0A0E2A', bgCard:'#0D1235', surface:'#111840', surfaceAlt:'#1A2255',
    border:'#1E2A6E', borderLight:'#2A3A8A',
    primary:'#00D4FF', primaryGlow:'rgba(0,212,255,0.18)',
    accent:'#00FF88',
    income:'#00E676', incomeLight:'rgba(0,230,118,0.12)',
    expense:'#FF4081', expenseLight:'rgba(255,64,129,0.12)',
    cat50:'#00D4FF', cat50Light:'rgba(0,212,255,0.12)',
    cat30:'#FFB800', cat30Light:'rgba(255,184,0,0.12)',
    cat20:'#00E676', cat20Light:'rgba(0,230,118,0.12)',
    text:'#E8EEFF', textSec:'#7A8DC8', textMuted:'#4A5A99',
    yellow:'#FFD700', tabBar:'#070B1F', tabActive:'#00D4FF', tabInactive:'#3D4E88',
    rankDescontrolado:'#FF4081', rankEquilibrado:'#FFB800', rankElite:'#00E676',
  },
  light: {
    bg:'#F0F4FF', bgCard:'#FFFFFF', surface:'#FFFFFF', surfaceAlt:'#E8EEFF',
    border:'#D0D8F0', borderLight:'#6C7FCC',
    primary:'#1B4FFF', primaryGlow:'rgba(27,79,255,0.12)',
    accent:'#00CC6A',
    income:'#00A855', incomeLight:'rgba(0,168,85,0.10)',
    expense:'#E0144C', expenseLight:'rgba(224,20,76,0.10)',
    cat50:'#1B4FFF', cat50Light:'rgba(27,79,255,0.10)',
    cat30:'#D97706', cat30Light:'rgba(217,119,6,0.10)',
    cat20:'#059669', cat20Light:'rgba(5,150,105,0.10)',
    text:'#0A0E2A', textSec:'#4A5A99', textMuted:'#8A9ABB',
    yellow:'#D97706', tabBar:'#FFFFFF', tabActive:'#1B4FFF', tabInactive:'#8A9ABB',
    rankDescontrolado:'#E0144C', rankEquilibrado:'#D97706', rankElite:'#059669',
  },
};
const useThemeColors = (theme) => THEMES_JS[theme] ?? THEMES_JS.dark;

/* ═══════════════════════════════════════════════════════════
   COMPONENTES BASE
   ═══════════════════════════════════════════════════════════ */

/* Ionicons substitui @expo/vector-icons — mesmo catálogo de nomes */
function Icon({ name, size = 18, color = '#fff', style, className }) {
  return <ion-icon name={name} style={{ fontSize: size, color, ...style }} class={className}></ion-icon>;
}

/* Logo: usa a imagem em assets/TryEase_Logo.png se existir; senão usa o
   fallback estilizado com a letra "T" (idêntico ao TryEaseLogo() do RN).
   Para usar a logo real, coloque o arquivo em assets/TryEase_Logo.png
   ao lado deste index.html — a tag <img> abaixo é ativada automaticamente
   quando o load tiver sucesso. */
function TryEaseLogo({ size = 48 }) {
  const { C } = useApp();
  const [imgError, setImgError] = useState(false);
  if (!imgError) {
    return (
      <img
        src="assets/TryEase_Logo.png"
        alt="Logo TryEase"
        className="te-logo-img"
        style={{ width: size, height: size }}
        onError={() => setImgError(true)}
      />
    );
  }
  return (
    <div className="te-logo-fallback" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      T
    </div>
  );
}

function Btn({ label, onClick, variant = 'primary', disabled, loading: busy, style, icon, className = '', type = 'button' }) {
  const handleClick = useDebounce(useCallback((e) => { onClick?.(e); }, [onClick]), 600);
  return (
    <button
      type={type}
      onClick={handleClick}
      disabled={disabled || busy}
      className={`te-btn te-btn-${variant} ${className}`}
      style={style}
      aria-label={label}
    >
      {busy ? <span className="te-spinner-sm" /> : (
        <Fragment>
          {icon && <Icon name={icon} size={16} />}
          <span>{label}</span>
        </Fragment>
      )}
    </button>
  );
}

function Input({ label, value, onChange, placeholder, type = 'text', error, right, maxLength, autoComplete, inputMode }) {
  const [focused, setFocused] = useState(false);
  return (
    <div className="te-field">
      {label && <label className="te-field-label">{label}</label>}
      <div className={`te-input-wrap ${focused ? 'focused' : ''} ${error ? 'error' : ''}`}>
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          autoComplete={autoComplete}
          inputMode={inputMode}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-label={label || placeholder}
        />
        {right}
      </div>
      {!!error && <div className="te-input-error" role="alert">{error}</div>}
    </div>
  );
}

function Card({ children, style, onClick, className = '', glowColor }) {
  const extra = glowColor ? {
    borderColor: `${glowColor}40`,
    boxShadow: `0 4px 14px ${glowColor}30`,
  } : {};
  return (
    <div
      className={`te-card ${className}`}
      style={{ ...extra, ...style }}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      {children}
    </div>
  );
}

function ProgressBar({ current, ideal, color, lightColor, label }) {
  const pct = ideal > 0 ? Math.min(safeNum(current / ideal) * 100, 100) : 0;
  const over = ideal > 0 && current > ideal;
  const [animated, setAnimated] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setAnimated(pct), 50);
    return () => clearTimeout(t);
  }, [pct]);
  return (
    <div className="te-progress-block">
      <div className="te-progress-head">
        <span className="lbl">{label}</span>
        <span className="val" style={{ color: over ? 'var(--expense)' : color }}>
          {fmt(current)} / {fmt(ideal)}
        </span>
      </div>
      <div className="te-progress-track" style={{ backgroundColor: lightColor }}
        role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className="te-progress-fill" style={{ width: `${animated}%`, backgroundColor: over ? 'var(--expense)' : color }} />
      </div>
    </div>
  );
}

/* Gráfico de barras simples (categoria) */
function BarChart({ data }) {
  const [animated, setAnimated] = useState(false);
  useEffect(() => { const t = setTimeout(() => setAnimated(true), 50); return () => clearTimeout(t); }, [data]);
  if (!data || data.length === 0) return null;
  const maxVal = Math.max(...data.map(d => safeNum(d.value)), 1);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-around', height: 120, paddingTop: 8 }}
      role="img" aria-label="Gráfico de barras de gastos por categoria">
      {data.map((d, i) => {
        const safeVal = safeNum(d.value);
        const pct = Math.max((safeVal / maxVal) * 100, safeVal > 0 ? 3 : 0);
        return (
          <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <span style={{ color: 'var(--textSec)', fontSize: 9 }}>{fmt(safeVal).replace('R$ ', '')}</span>
            <div style={{ width: '55%', height: 80, display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
                          borderRadius: 6, overflow: 'hidden', backgroundColor: `${d.color}22` }}>
              <div style={{
                width: '100%', backgroundColor: d.color, borderRadius: 6,
                height: animated ? `${pct}%` : '0%', transition: `height .7s ease ${i * 0.1}s`,
              }} />
            </div>
            <span style={{ color: 'var(--textMuted)', fontSize: 10, textAlign: 'center' }}>{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   GRÁFICO RECEITA × DESPESA POR MÊS
   ═══════════════════════════════════════════════════════════ */

function MonthlyChart({ transactions }) {
  const { C } = useApp();
  const currentYear = new Date().getFullYear();
  const availableYears = useMemo(() => getAvailableYears(transactions), [transactions]);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [animated, setAnimated] = useState(false);

  const monthlyData = useMemo(() => calcMonthlyByYear(transactions, selectedYear), [transactions, selectedYear]);
  const maxVal = useMemo(
    () => Math.max(...monthlyData.map(m => Math.max(safeNum(m.income), safeNum(m.expense))), 1),
    [monthlyData]
  );
  const totals = useMemo(() => ({
    income: monthlyData.reduce((s, m) => s + safeNum(m.income), 0),
    expense: monthlyData.reduce((s, m) => s + safeNum(m.expense), 0),
  }), [monthlyData]);

  useEffect(() => { setAnimated(false); const t = setTimeout(() => setAnimated(true), 50); return () => clearTimeout(t); }, [selectedYear, transactions]);

  const currentMonth = new Date().getMonth();
  const currentMonthData = monthlyData[currentMonth];
  const annualBalance = totals.income - totals.expense;

  const idx = availableYears.indexOf(selectedYear);
  const goYear = (dir) => {
    const next = dir > 0 ? availableYears[idx + 1] : availableYears[idx - 1];
    if (next !== undefined) setSelectedYear(next);
  };

  return (
    <Card style={{ marginBottom: 0 }}>
      <div className="te-chart-head">
        <h3 className="te-card-title" style={{ marginBottom: 0 }}>Receita × Despesa por Mês</h3>
        <div className="te-year-switch">
          <button onClick={() => goYear(1)} disabled={idx >= availableYears.length - 1} aria-label="Ano anterior">
            <Icon name="chevron-back" size={18} color="var(--primary)" />
          </button>
          <span className="te-year-label">{selectedYear}</span>
          <button onClick={() => goYear(-1)} disabled={idx <= 0} aria-label="Próximo ano">
            <Icon name="chevron-forward" size={18} color="var(--primary)" />
          </button>
        </div>
      </div>

      <div className="te-mini-stats">
        {[
          { bg: C.incomeLight, color: C.income, label: '↑ Receitas', val: totals.income },
          { bg: C.expenseLight, color: C.expense, label: '↓ Despesas', val: totals.expense },
          { bg: annualBalance >= 0 ? C.incomeLight : C.expenseLight, color: annualBalance >= 0 ? C.income : C.expense, label: '= Saldo', val: annualBalance },
        ].map((item, i) => (
          <div key={i} className="te-mini-stat" style={{ backgroundColor: item.bg }}>
            <div className="l" style={{ color: item.color }}>{item.label}</div>
            <div className="v" style={{ color: item.color }}>{fmt(item.val)}</div>
          </div>
        ))}
      </div>

      <div className="te-bars-scroll">
        <div className="te-monthly-bars">
          {monthlyData.map((d, i) => {
            const incomeH = Math.max((safeNum(d.income) / maxVal) * 90, d.income > 0 ? 4 : 0);
            const expenseH = Math.max((safeNum(d.expense) / maxVal) * 90, d.expense > 0 ? 4 : 0);
            return (
              <div key={d.month} className="te-monthly-bar-item" style={{ opacity: d.hasData ? 1 : 0.25 }}>
                <div className="te-monthly-bar-pair">
                  <div className="te-bar-col">
                    <div className="te-bar-fill" style={{ backgroundColor: C.income, height: animated ? incomeH : 0, transitionDelay: `${i * 0.05}s` }} />
                  </div>
                  <div className="te-bar-col">
                    <div className="te-bar-fill" style={{ backgroundColor: C.expense, height: animated ? expenseH : 0, transitionDelay: `${i * 0.05 + 0.12}s` }} />
                  </div>
                </div>
                <span className="te-monthly-bar-label">{d.monthLabel}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="te-legend">
        {[{ color: C.income, label: 'Receita' }, { color: C.expense, label: 'Despesa' }].map(item => (
          <div key={item.label} className="te-legend-item">
            <span className="te-legend-dot" style={{ backgroundColor: item.color }} />
            <span>{item.label}</span>
          </div>
        ))}
      </div>

      {selectedYear === currentYear && currentMonthData?.hasData && (
        <div className="te-current-month-box">
          <p className="ttl">{MONTH_LABELS_FULL[currentMonth]} (mês atual)</p>
          <div className="te-current-month-row">
            <span style={{ color: C.income }}>↑ {fmt(currentMonthData.income)}</span>
            <span style={{ color: C.expense }}>↓ {fmt(currentMonthData.expense)}</span>
            <span style={{ color: safeNum(currentMonthData.balance) >= 0 ? C.income : C.expense }}>
              = {fmt(currentMonthData.balance)}
            </span>
          </div>
        </div>
      )}
    </Card>
  );
}

/* ═══════════════════════════════════════════════════════════
   GRÁFICO DE ADERÊNCIA AO MÉTODO 50·30·20
   ═══════════════════════════════════════════════════════════ */

function AdherenceChart({ adherenceData }) {
  const { C } = useApp();
  const [animated, setAnimated] = useState(false);

  const periodOptions = useMemo(() => {
    const opts = [];
    const now = new Date();
    [3, 6, 9, 12].forEach(n => {
      const from = new Date(now.getFullYear(), now.getMonth() - n + 1, 1);
      opts.push({ k: n, label: `${MONTH_LABELS_SHORT[from.getMonth()]}–${MONTH_LABELS_SHORT[now.getMonth()]}` });
    });
    return opts;
  }, []);

  const [period, setPeriod] = useState(6);
  const filtered = useMemo(() => (Array.isArray(adherenceData) ? adherenceData : []).slice(-period), [adherenceData, period]);

  useEffect(() => { setAnimated(false); const t = setTimeout(() => setAnimated(true), 50); return () => clearTimeout(t); }, [filtered]);

  const avgAdherence = filtered.length
    ? Math.round(filtered.reduce((s, d) => s + safeNum(d.adherence), 0) / filtered.length)
    : 0;

  const getColor = (pct) => pct >= 85 ? C.rankElite : pct >= 55 ? C.rankEquilibrado : C.rankDescontrolado;
  const chartInnerH = 116;

  return (
    <Card style={{ marginBottom: 0 }}>
      <div className="te-chart-head">
        <h3 className="te-card-title" style={{ marginBottom: 0 }}>Aderência ao Método 50·30·20</h3>
        <div style={{ textAlign: 'right' }}>
          <div style={{ color: getColor(avgAdherence), fontSize: 18, fontWeight: 900 }}>{avgAdherence}%</div>
          <div style={{ color: 'var(--textMuted)', fontSize: 10 }}>média</div>
        </div>
      </div>

      <div className="te-period-chips">
        {periodOptions.map(p => (
          <button key={p.k} className={`te-chip ${period === p.k ? 'active' : ''}`} onClick={() => setPeriod(p.k)}
            aria-pressed={period === p.k}>
            {p.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="te-adh-empty">
          <Icon name="bar-chart" size={32} color="var(--textMuted)" />
          <p>Adicione transações em diferentes categorias para ver a aderência</p>
        </div>
      ) : (
        <Fragment>
          <div className="te-adh-chart-row">
            <div className="te-adh-yaxis">
              {[100, 75, 50, 25, 0].map(v => <span key={v}>{v}%</span>)}
            </div>
            <div className="te-adh-plot">
              {[75, 50, 25].map(v => (
                <div key={v} className="te-adh-gridline" style={{ top: `${((100 - v) / 100) * chartInnerH}px` }} />
              ))}
              <div className="te-adh-goalline" style={{ top: `${((100 - 85) / 100) * chartInnerH}px` }} />
              <div className="te-adh-bars">
                {filtered.map((d, i) => {
                  const barH = Math.max((safeNum(d.adherence) / 100) * chartInnerH, 4);
                  const color = getColor(safeNum(d.adherence));
                  return (
                    <div key={d.month || i} className="te-adh-bar-item" style={{ width: 28 }}>
                      <span className="te-adh-bar-pct">{safeNum(d.adherence)}%</span>
                      <div className="te-adh-bar-track" style={{ width: 28, height: chartInnerH }}>
                        <div className="te-adh-bar-fill" style={{
                          width: 28, backgroundColor: color,
                          height: animated ? barH : 0, transitionDelay: `${i * 0.06}s`,
                        }} />
                      </div>
                      <span className="te-adh-bar-month">{getMonthLabel(d.month)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="te-adh-legend">
            {[
              { color: C.rankElite, label: 'Ótimo (≥85%)' },
              { color: C.rankEquilibrado, label: 'Regular (55-84%)' },
              { color: C.rankDescontrolado, label: 'Baixo (<55%)' },
            ].map(item => (
              <div key={item.label} className="te-adh-legend-item">
                <span className="te-legend-dot" style={{ backgroundColor: item.color, display: 'inline-block' }} />
                <span>{item.label}</span>
              </div>
            ))}
            <div className="te-adh-legend-item">
              <span className="te-adh-legend-line" />
              <span>Meta 85%</span>
            </div>
          </div>
        </Fragment>
      )}
    </Card>
  );
}

/* ═══════════════════════════════════════════════════════════
   RANKING BADGE
   ═══════════════════════════════════════════════════════════ */

function RankingBadge({ ranking }) {
  const { C } = useApp();
  const [visible, setVisible] = useState(false);
  useEffect(() => { const t = setTimeout(() => setVisible(true), 30); return () => clearTimeout(t); }, [ranking?.level]);

  const RANK_COLORS = { elite: C.rankElite, equilibrado: C.rankEquilibrado, descontrolado: C.rankDescontrolado, sem_dados: C.textMuted };
  const RANK_ICONS = { elite: 'trophy', equilibrado: 'scale', descontrolado: 'warning', sem_dados: 'bar-chart' };

  if (!ranking) return null;
  const color = RANK_COLORS[ranking.level] ?? C.textMuted;

  return (
    <div className="te-ranking-card-wrap" style={{ opacity: visible ? 1 : 0, transition: 'opacity .5s ease' }}>
      <Card glowColor={color} className="te-ranking-card">
        <div className="te-ranking-head">
          <div className="te-ranking-icon-wrap" style={{ backgroundColor: `${color}20` }}>
            <Icon name={RANK_ICONS[ranking.level] ?? 'bar-chart'} size={20} color={color} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="te-ranking-eyebrow">Ranking · Aderência 50·30·20</p>
            <p className="te-ranking-label" style={{ color }}>{ranking.label}</p>
          </div>
          {ranking.level !== 'sem_dados' && (
            <div className="te-ranking-pct-circle" style={{ borderColor: color, backgroundColor: `${color}18` }}>
              <span style={{ color }}>{safeNum(ranking.adherence)}%</span>
            </div>
          )}
        </div>
        <p className="te-ranking-desc">{ranking.description}</p>
        <div>
          <div className="te-ranking-track">
            {['descontrolado', 'equilibrado', 'elite'].map(l => (
              <div key={l} className="te-ranking-seg" style={{ backgroundColor: RANK_COLORS[l], opacity: ranking.level === l ? 1 : 0.2 }} />
            ))}
          </div>
          <div className="te-ranking-scale">
            <span>{'< 55%'}</span><span>55–84%</span><span>{'≥ 85%'}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   RECEITA POR CATEGORIA
   ═══════════════════════════════════════════════════════════ */

function IncomeByCategorySection({ stats }) {
  const { C } = useApp();
  const [animated, setAnimated] = useState(false);
  useEffect(() => { const t = setTimeout(() => setAnimated(true), 80); return () => clearTimeout(t); }, [stats]);

  if (!stats) return null;
  const COLOR_MAP = {
    '50': { color: C.cat50, bg: C.cat50Light },
    '30': { color: C.cat30, bg: C.cat30Light },
    '20': { color: C.cat20, bg: C.cat20Light },
  };
  const items = CATEGORIES
    .filter(c => safeNum(stats.incomeByCat?.[c.k]) > 0)
    .map(c => ({ ...c, value: safeNum(stats.incomeByCat[c.k]), ...COLOR_MAP[c.k] }));

  if (items.length === 0) return null;

  return (
    <Card>
      <h3 className="te-card-title te-card-title-center">Receita por Categoria</h3>
      {items.map(item => {
        const pct = stats.totalIncome > 0 ? ((item.value / stats.totalIncome) * 100).toFixed(1) : '0';
        const widthPct = Math.min(item.value / Math.max(stats.totalIncome, 1), 1) * 100;
        return (
          <div key={item.k} className="te-inc-row">
            <div style={{ width: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
                <div className="te-inc-icon" style={{ backgroundColor: item.bg }}>
                  <Icon name={item.icon} size={16} color={item.color} />
                </div>
                <div className="te-inc-info">
                  <p className="te-inc-name">{item.label}</p>
                  <p className="te-inc-pct">{pct}% do total</p>
                </div>
                <span className="te-inc-val" style={{ color: item.color }}>{fmt(item.value)}</span>
              </div>
              <div className="te-inc-bar-track" style={{ backgroundColor: item.bg }}>
                <div className="te-inc-bar-fill" style={{ width: animated ? `${widthPct}%` : '0%', backgroundColor: item.color }} />
              </div>
            </div>
          </div>
        );
      })}
      <div className="te-inc-total-row">
        <span style={{ color: 'var(--textSec)', fontSize: 13, fontWeight: 700 }}>Total de Receitas</span>
        <span style={{ color: C.income, fontSize: 14, fontWeight: 900 }}>{fmt(stats.totalIncome)}</span>
      </div>
    </Card>
  );
}

function DistribPanel({ stats }) {
  const { C } = useApp();
  if (!stats) return null;
  const items = [
    { label: 'Necessidades', icon: 'home', pct: 50, value: stats.distrib50, color: C.cat50, bg: C.cat50Light },
    { label: 'Desejos', icon: 'sparkles', pct: 30, value: stats.distrib30, color: C.cat30, bg: C.cat30Light },
    { label: 'Economia', icon: 'trending-up', pct: 20, value: stats.distrib20, color: C.cat20, bg: C.cat20Light },
  ];
  return (
    <Card>
      <h3 className="te-card-title te-card-title-center">Distribuição ideal da receita (50·30·20)</h3>
      {items.map((item, i) => (
        <div key={i} className="te-distrib-row">
          <div className="te-distrib-icon" style={{ backgroundColor: item.bg }}>
            <Icon name={item.icon} size={16} color={item.color} />
          </div>
          <div className="te-distrib-info">
            <p className="te-distrib-label">{item.label}</p>
            <p className="te-distrib-pct">{item.pct}% da receita</p>
          </div>
          <span className="te-distrib-val" style={{ color: item.color }}>{fmt(item.value)}</span>
        </div>
      ))}
      {safeNum(stats.totalIncome) === 0 && (
        <p className="te-empty-note">Adicione uma receita para ver a distribuição automática</p>
      )}
    </Card>
  );
}

/* ═══════════════════════════════════════════════════════════
   SELETOR DE DATA
   ═══════════════════════════════════════════════════════════ */

function DateSelector({ dateOpt, setDateOpt, customDate, setCustomDate }) {
  const [pickerInput, setPickerInput] = useState(customDate ? customDate.split('-').reverse().join('/') : '');

  const handleCustomDateChange = useCallback((text) => {
    let d = text.replace(/\D/g, '').slice(0, 8);
    let f = d;
    if (d.length > 2) f = `${d.slice(0, 2)}/${d.slice(2)}`;
    if (d.length > 4) f = `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
    setPickerInput(f);
    if (d.length === 8) {
      const iso = `${d.slice(4, 8)}-${d.slice(2, 4)}-${d.slice(0, 2)}`;
      const dt = new Date(iso + 'T12:00:00');
      if (!isNaN(dt.getTime())) setCustomDate(iso);
    }
  }, [setCustomDate]);

  return (
    <div>
      <div className="te-date-row">
        <span className="lbl"><Icon name="calendar" size={15} color="var(--primary)" />Data:</span>
        {['hoje', 'ontem', 'custom'].map(opt => (
          <button
            key={opt}
            className={`te-date-btn ${dateOpt === opt ? 'active' : ''}`}
            onClick={() => {
              setDateOpt(opt);
              if (opt === 'custom' && !customDate) {
                const today = getTodayISO();
                setCustomDate(today);
                setPickerInput(today.split('-').reverse().join('/'));
              }
            }}
            aria-pressed={dateOpt === opt}
          >
            {opt === 'hoje' ? 'Hoje' : opt === 'ontem' ? 'Ontem' : 'Personalizada'}
          </button>
        ))}
      </div>
      {dateOpt === 'custom' && (
        <div style={{ marginTop: 10 }}>
          <input
            className="te-title-input"
            value={pickerInput}
            onChange={(e) => handleCustomDateChange(e.target.value)}
            placeholder="DD/MM/AAAA"
            inputMode="numeric"
            maxLength={10}
            aria-label="Data personalizada"
          />
          {customDate && <div className="te-date-hint">Data selecionada: {fmtDate(customDate)}</div>}
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   ITEM DE TRANSAÇÃO
   ═══════════════════════════════════════════════════════════ */

function TxItem({ tx, onDelete, onEdit }) {
  const { C } = useApp();
  const [removing, setRemoving] = useState(false);

  const handleDelete = useCallback((e) => {
    e.stopPropagation();
    if (!tx) return;
    if (window.confirm(`Remover "${tx.title || 'esta transação'}"?`)) {
      setRemoving(true);
      setTimeout(() => onDelete?.(tx.id), 220);
    }
  }, [tx, onDelete]);

  if (!tx) return null;
  const isIncome = tx.type === 'income';

  const CAT_CONFIG = {
    '50': { color: C.cat50, bg: C.cat50Light, label: 'Necessidades', icon: 'home' },
    '30': { color: C.cat30, bg: C.cat30Light, label: 'Desejos', icon: 'sparkles' },
    '20': { color: C.cat20, bg: C.cat20Light, label: 'Economia', icon: 'trending-up' },
  };
  const CAT_LIGHTS = { '50': C.cat50Light, '30': C.cat30Light, '20': C.cat20Light };
  const CAT_COLORS = { '50': C.cat50, '30': C.cat30, '20': C.cat20 };

  const display = tx.distribuida
    ? { icon: 'scale', label: isIncome ? 'Receita Distribuída' : 'Despesa Distribuída', bg: C.primaryGlow, color: C.primary }
    : isIncome
      ? (() => {
          const found = CATEGORIES.find(c => c.k === (tx.incomeCategory || '50')) ?? CATEGORIES[0];
          return { icon: found.icon, label: found.label, bg: CAT_LIGHTS[found.k] ?? C.incomeLight, color: CAT_COLORS[found.k] ?? C.income };
        })()
      : CAT_CONFIG[tx.category] ?? { icon: 'cash', label: 'Despesa', bg: C.surfaceAlt, color: C.expense };

  return (
    <div
      className="te-tx-card"
      style={{ opacity: removing ? 0 : 1 }}
      onClick={() => onEdit?.(tx)}
      role="button"
      tabIndex={0}
      aria-label={`${tx.title}. ${isIncome ? 'Receita' : 'Despesa'} de ${fmt(tx.amount)}. ${display.label}. ${fmtDate(tx.date)}. Clique para editar.`}
    >
      <div className="te-tx-icon" style={{ backgroundColor: display.bg }}>
        <Icon name={display.icon} size={18} color={display.color} />
      </div>
      <div className="te-tx-info">
        <p className="te-tx-title">{tx.title || 'Sem título'}</p>
        <p className="te-tx-meta">{display.label} · {fmtDate(tx.date)}</p>
      </div>
      <div className="te-tx-right">
        <span className="te-tx-amount" style={{ color: isIncome ? C.income : C.expense }}>
          {isIncome ? '+' : '-'}{fmt(tx.amount)}
        </span>
        <button className="te-tx-del" onClick={handleDelete} aria-label={`Remover ${tx.title}`}>
          <Icon name="close" size={16} color="var(--textMuted)" />
        </button>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   TECLADO NUMÉRICO CUSTOMIZADO
   ═══════════════════════════════════════════════════════════ */

const NUM_ROWS = [['1','2','3'],['4','5','6'],['7','8','9'],['','0','DEL']];

function NumericKeypad({ onPress }) {
  return (
    <div className="te-keypad">
      {NUM_ROWS.map((row, ri) => (
        <div key={ri} className="te-keypad-row">
          {row.map((d, di) => (
            <button
              key={di}
              disabled={!d}
              onClick={() => d && onPress(d)}
              className={`te-key ${d === 'DEL' ? 'del' : ''} ${d === '' ? 'empty' : ''}`}
              aria-label={d === 'DEL' ? 'Apagar' : d === '' ? undefined : `Dígito ${d}`}
            >
              {d === 'DEL' ? <Icon name="backspace" size={18} color="var(--expense)" /> : d}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   PICKER DE CATEGORIA
   ═══════════════════════════════════════════════════════════ */

function CategoryPicker({ value, onChange, options }) {
  const { C } = useApp();
  if (!options || options.length === 0) return null;
  const idx = options.findIndex(o => o.k === value);
  const cur = options[Math.max(idx, 0)] ?? options[0];
  const COLOR_MAP = { '50': C.cat50, '30': C.cat30, '20': C.cat20 };
  return (
    <button
      className="te-category-picker"
      onClick={() => onChange(options[(Math.max(idx, 0) + 1) % options.length].k)}
      aria-label={`Categoria atual: ${cur.label}. Toque para trocar.`}
    >
      <span className="te-category-picker-left">
        <Icon name={cur.icon} size={16} color={COLOR_MAP[cur.k] ?? 'var(--text)'} />
        <span style={{ color: COLOR_MAP[cur.k] ?? 'var(--text)' }}>{cur.label}</span>
      </span>
      <Icon name="chevron-down" size={16} color="var(--textSec)" />
    </button>
  );
}

/* ═══════════════════════════════════════════════════════════
   MODAL: ADICIONAR / EDITAR TRANSAÇÃO
   ═══════════════════════════════════════════════════════════ */

const INITIAL_MODAL_STATE = {
  rawAmount: '', title: '', dateOpt: 'hoje', customDate: getTodayISO(),
  category: '50', incomeCategory: '50', type: 'income', distribuida: false,
};

function AddIncomeModal({ visible, onClose, editingTx }) {
  const { addTransaction, editTransaction } = useApp();
  const isEditing = !!editingTx;

  const [state, setState] = useState(INITIAL_MODAL_STATE);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [renderVisible, setRenderVisible] = useState(false); // controla montagem para animação de entrada/saída

  const { rawAmount, title, dateOpt, customDate, category, incomeCategory, type, distribuida } = state;
  const set = useCallback((key, val) => setState(prev => ({ ...prev, [key]: val })), []);

  useEffect(() => {
    if (visible && editingTx) {
      const cents = Math.round(safeNum(editingTx.amount) * 100);
      setState({
        rawAmount: String(cents),
        title: editingTx.title || '',
        dateOpt: 'custom',
        customDate: editingTx.date || getTodayISO(),
        category: editingTx.category || '50',
        incomeCategory: editingTx.incomeCategory || '50',
        type: editingTx.type || 'income',
        distribuida: Boolean(editingTx.distribuida),
      });
    } else if (visible && !editingTx) {
      setState(INITIAL_MODAL_STATE);
    }
  }, [visible, editingTx]);

  useEffect(() => {
    if (visible) {
      setRenderVisible(true);
    } else {
      const t = setTimeout(() => setRenderVisible(false), 350);
      return () => clearTimeout(t);
    }
  }, [visible]);

  // Escape para fechar
  useEffect(() => {
    if (!visible) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  const handleAmountInput = useCallback((digit) => {
    setState(prev => {
      let next;
      if (digit === 'DEL') next = prev.rawAmount.slice(0, -1);
      else next = (prev.rawAmount + digit).replace(/^0+/, '') || '0';
      return { ...prev, rawAmount: next.slice(0, 10) };
    });
  }, []);

  const handleConfirmar = useCallback(async () => {
    const e = {};
    const trimTitle = title.trim();
    if (!trimTitle) e.title = 'Informe um título';
    else if (trimTitle.length > 80) e.title = 'Título muito longo (máx 80 chars)';
    if (!rawAmount || parseMoney(rawAmount) <= 0) e.amount = 'Informe um valor válido';
    else if (parseMoney(rawAmount) > 9999999.99) e.amount = 'Valor muito alto';
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    setSaving(true);
    try {
      const txData = {
        title: trimTitle,
        amount: parseMoney(rawAmount),
        type,
        category: type === 'expense' && !distribuida ? category : (type === 'expense' ? '50' : null),
        incomeCategory: type === 'income' && !distribuida ? incomeCategory : null,
        distribuida,
        date: getDateByOption(dateOpt, customDate),
      };
      if (isEditing) await editTransaction(editingTx.id, txData);
      else await addTransaction(txData);
      onClose();
    } catch (err) {
      console.error('[TryEase] handleConfirmar:', err);
      window.alert('Não foi possível salvar a transação. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }, [title, rawAmount, type, category, incomeCategory, distribuida, dateOpt, customDate,
      isEditing, editingTx, addTransaction, editTransaction, onClose]);

  if (!renderVisible) return null;

  const isPositive = type === 'income';
  const displayAmount = rawAmount ? maskMoney(rawAmount) : '';

  return (
    <div className={`te-modal-overlay ${visible ? 'show' : ''}`} onClick={onClose} role="presentation">
      <div className="te-modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="te-modal-head">
          <TryEaseLogo size={28} />
          <p className="te-modal-head-title">{isEditing ? 'Editar Transação' : 'Nova Transação'}</p>
          <button className="te-modal-close" onClick={onClose} aria-label="Fechar">
            <Icon name="close" size={22} />
          </button>
        </div>

        <div className="te-type-toggle">
          {[{ k: 'income', label: '+ Receita' }, { k: 'expense', label: '- Despesa' }].map(t => (
            <button
              key={t.k}
              className={`te-type-btn ${type === t.k ? `active ${t.k}` : ''}`}
              onClick={() => set('type', t.k)}
              aria-pressed={type === t.k}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="te-amount-display" style={{ borderColor: isPositive ? 'var(--income)' : 'var(--expense)' }}
          aria-label={`Valor: ${displayAmount || 'zero'}`}>
          <p className="te-amount-text" style={{ color: isPositive ? 'var(--income)' : 'var(--expense)' }}>
            {isPositive ? '+ ' : '- '}{displayAmount || 'R$ 0,00'}
          </p>
        </div>
        {!!errors.amount && <p className="te-amount-error" role="alert">{errors.amount}</p>}

        <div style={{ marginTop: 8 }}>
          <label className="te-field-label">Título:</label>
          <input
            className={`te-title-input ${errors.title ? 'error' : ''}`}
            value={title}
            onChange={(e) => set('title', e.target.value)}
            placeholder={isPositive ? 'Ex: Salário, Freelance...' : 'Ex: Aluguel, Mercado...'}
            maxLength={80}
            aria-label="Título da transação"
          />
          {!!errors.title && <div className="te-input-error" role="alert">{errors.title}</div>}
        </div>

        <DateSelector dateOpt={dateOpt} setDateOpt={(v) => set('dateOpt', v)} customDate={customDate} setCustomDate={(v) => set('customDate', v)} />

        <div style={{ marginTop: 12 }}>
          <button
            onClick={() => set('distribuida', !distribuida)}
            className={`te-distrib-toggle ${distribuida ? 'on' : ''}`}
            aria-pressed={distribuida}
            role="checkbox"
            aria-checked={distribuida}
          >
            <span className="te-distrib-toggle-left">
              <Icon name="scale" size={16} color={distribuida ? 'var(--primary)' : 'var(--textSec)'} />
              <span>
                <p className="ttl">{isPositive ? 'Receita Distribuída' : 'Despesa Distribuída'}</p>
                <p className="sub">Distribui automaticamente: 50·30·20</p>
              </span>
            </span>
            <span className={`te-checkbox ${distribuida ? 'on' : ''}`}>
              {distribuida && <Icon name="checkmark" size={14} />}
            </span>
          </button>

          {!distribuida && (
            <Fragment>
              <label className="te-field-label" style={{ display: 'block', marginBottom: 8 }}>Categoria:</label>
              <CategoryPicker
                value={isPositive ? incomeCategory : category}
                onChange={(v) => set(isPositive ? 'incomeCategory' : 'category', v)}
                options={CATEGORIES}
              />
            </Fragment>
          )}
        </div>

        <NumericKeypad onPress={handleAmountInput} />

        <div className="te-modal-actions">
          <Btn label={isEditing ? 'Salvar alterações' : 'Confirmar'} onClick={handleConfirmar} loading={saving} variant="accent" />
          <Btn label="Cancelar" onClick={onClose} variant="ghost" />
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   TELAS DE AUTENTICAÇÃO
   ═══════════════════════════════════════════════════════════ */

function LoginScreen({ onNavigate }) {
  const { login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const handleLogin = useCallback(async (e) => {
    e?.preventDefault?.();
    const errs = {};
    if (!email.trim()) errs.email = 'Informe o email';
    else if (!email.includes('@')) errs.email = 'Email inválido';
    if (!password) errs.password = 'Informe a senha';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    try { await login(email.trim().toLowerCase(), password); }
    catch (err) { window.alert(err.message || 'Não foi possível entrar.'); }
    finally { setBusy(false); }
  }, [email, password, login]);

  return (
    <div className="te-auth-screen">
      <form className="te-auth-box te-fade-enter" onSubmit={handleLogin}>
        <p className="te-auth-welcome">Seja bem-vindo(a)!</p>
        <div className="te-logo-card">
          <TryEaseLogo size={72} />
          <p className="te-logo-card-title"><span>Try</span>ease</p>
          <p className="te-logo-card-sub">Controle financeiro inteligente</p>
        </div>

        <Input label="E-mail" value={email} onChange={setEmail} type="email" error={errors.email} maxLength={120} autoComplete="email" />
        <Input
          label="Senha" value={password} onChange={setPassword}
          type={showPass ? 'text' : 'password'} error={errors.password} maxLength={64} autoComplete="current-password"
          right={
            <button type="button" className="te-input-eye" onClick={() => setShowPass(p => !p)} aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}>
              <Icon name={showPass ? 'eye-off' : 'eye'} size={18} color="var(--textMuted)" />
            </button>
          }
        />
        <Btn type="submit" label="Entrar" onClick={handleLogin} loading={busy} variant="accent" style={{ marginTop: 8, marginBottom: 20 }} />
        <div className="te-auth-links">
          <button type="button" className="te-link-primary" onClick={() => onNavigate('register')}>Criar conta</button>
          <button type="button" className="te-link-yellow" onClick={() => onNavigate('forgot')}>Esqueceu a senha?</button>
        </div>
      </form>
    </div>
  );
}

function RegisterScreen({ onNavigate }) {
  const { register } = useApp();
  const [fields, setFields] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const setF = (k, v) => setFields(p => ({ ...p, [k]: v }));

  const handleRegister = useCallback(async (e) => {
    e?.preventDefault?.();
    const { name, email, password, confirm } = fields;
    const errs = {};
    if (!name.trim() || name.trim().length < 2) errs.name = 'Nome deve ter pelo menos 2 caracteres';
    if (!email.trim() || !email.includes('@')) errs.email = 'Email inválido';
    if (password.length < 6) errs.password = 'Mínimo 6 caracteres';
    if (password !== confirm) errs.confirm = 'Senhas não coincidem';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    try { await register(name.trim(), email.trim(), password); }
    catch (err) { window.alert(err.message || 'Não foi possível criar a conta.'); }
    finally { setBusy(false); }
  }, [fields, register]);

  return (
    <div className="te-auth-screen">
      <form className="te-auth-box te-fade-enter" onSubmit={handleRegister}>
        <button type="button" className="te-auth-back" onClick={() => onNavigate('login')}>
          <Icon name="chevron-back" size={16} color="var(--primary)" /> Voltar
        </button>
        <h2 className="te-auth-title">Criar conta</h2>
        <p className="te-auth-subtitle">Comece a controlar suas finanças</p>
        <Input label="Nome completo" value={fields.name} onChange={(v) => setF('name', v)} placeholder="João Silva" error={errors.name} maxLength={60} autoComplete="name" />
        <Input label="Email" value={fields.email} onChange={(v) => setF('email', v)} placeholder="seu@email.com" type="email" error={errors.email} maxLength={120} autoComplete="email" />
        <Input label="Senha" value={fields.password} onChange={(v) => setF('password', v)} placeholder="Mínimo 6 caracteres" type="password" error={errors.password} maxLength={64} autoComplete="new-password" />
        <Input label="Confirmar senha" value={fields.confirm} onChange={(v) => setF('confirm', v)} placeholder="Repita a senha" type="password" error={errors.confirm} maxLength={64} autoComplete="new-password" />
        <Btn type="submit" label="Criar conta" onClick={handleRegister} loading={busy} variant="accent" />
      </form>
    </div>
  );
}

function ForgotScreen({ onNavigate }) {
  const { recoverPassword } = useApp();
  const [fields, setFields] = useState({ email: '', newPass: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const setF = (k, v) => setFields(p => ({ ...p, [k]: v }));

  const handle = useCallback(async (e) => {
    e?.preventDefault?.();
    const { email, newPass, confirm } = fields;
    const errs = {};
    if (!email.trim() || !email.includes('@')) errs.email = 'Email inválido';
    if (newPass.length < 6) errs.newPass = 'Mínimo 6 caracteres';
    if (newPass !== confirm) errs.confirm = 'Senhas não coincidem';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    try { await recoverPassword(email.trim().toLowerCase(), newPass); onNavigate('login'); }
    catch (err) { window.alert(err.message || 'Não foi possível redefinir a senha.'); }
    finally { setBusy(false); }
  }, [fields, recoverPassword, onNavigate]);

  return (
    <div className="te-auth-screen">
      <form className="te-auth-box te-fade-enter" onSubmit={handle}>
        <button type="button" className="te-auth-back" onClick={() => onNavigate('login')}>
          <Icon name="chevron-back" size={16} color="var(--primary)" /> Voltar
        </button>
        <h2 className="te-auth-title">Redefinir senha</h2>
        <p className="te-auth-subtitle">Informe seu email e a nova senha</p>
        <Input label="Email cadastrado" value={fields.email} onChange={(v) => setF('email', v)} type="email" error={errors.email} maxLength={120} autoComplete="email" />
        <Input label="Nova senha" value={fields.newPass} onChange={(v) => setF('newPass', v)} type="password" error={errors.newPass} maxLength={64} autoComplete="new-password" />
        <Input label="Confirmar nova senha" value={fields.confirm} onChange={(v) => setF('confirm', v)} type="password" error={errors.confirm} maxLength={64} autoComplete="new-password" />
        <Btn type="submit" label="Redefinir senha" onClick={handle} loading={busy} variant="accent" />
      </form>
    </div>
  );
}

function AuthFlow() {
  const [screen, setScreen] = useState('login');
  if (screen === 'register') return <RegisterScreen onNavigate={setScreen} />;
  if (screen === 'forgot') return <ForgotScreen onNavigate={setScreen} />;
  return <LoginScreen onNavigate={setScreen} />;
}

/* ═══════════════════════════════════════════════════════════
   TELA: DASHBOARD
   Adaptação para desktop: grid de 2 colunas (te-dash-grid) para
   aproveitar a largura em 1920x1080 — na versão mobile cada bloco
   ficava em coluna única, aqui distribuímos saldo/categorias numa
   coluna e metas/ranking/transações em outra.
   ═══════════════════════════════════════════════════════════ */

function DashboardScreen({ onEdit }) {
  const { C, user, stats, transactions, ranking, removeTransaction } = useApp();
  const [showAll, setShowAll] = useState(false);
  const recent = showAll ? transactions : transactions.slice(0, 6);
  const name = user?.name?.split(' ')[0] || 'você';

  const catCards = [
    { label: 'Necessidades', value: stats.cat50, color: C.cat50, icon: 'home', pct: 50 },
    { label: 'Desejos', value: stats.cat30, color: C.cat30, icon: 'sparkles', pct: 30 },
  ];

  return (
    <div className="te-page te-fade-enter">
      <div className="te-page-head">
        <div>
          <p className="te-greeting">{greeting()}, {name} 👋</p>
          <h1 className="te-page-title">Resumo Financeiro</h1>
        </div>
        <div className="te-navbar-avatar" style={{ backgroundColor: C.cat50Light, color: C.cat50, width: 46, height: 46, fontSize: 18 }}>
          {(user?.name?.charAt(0) || '?').toUpperCase()}
        </div>
      </div>

      <div className="te-dash-grid">
        {/* ── COLUNA ESQUERDA: saldo, receita por categoria, distribuição, gastos por categoria ── */}
        <div className="te-col">
          <Card>
            <div className="te-balance-hero">
              <span className="te-balance-label">Saldo Atual</span>
              <p className={`te-balance-value ${safeNum(stats.balance) >= 0 ? 'pos' : 'neg'}`}>{fmt(stats.balance)}</p>
              <div className="te-balance-badges">
                <span className="te-badge income">↑ {fmt(stats.totalIncome)}</span>
                <span className="te-badge expense">↓ {fmt(stats.totalExpense)}</span>
              </div>
            </div>
          </Card>

          <IncomeByCategorySection stats={stats} />
          <DistribPanel stats={stats} />

          <div>
            <h3 className="te-card-title te-card-title-center">Gastos por Categoria</h3>
            <div className="te-cat-cards">
              {catCards.map((c, i) => (
                <div key={i} className="te-cat-card" style={{ borderLeftColor: c.color }}>
                  <Icon name={c.icon} size={22} color={c.color} />
                  <p className="te-cat-card-label">{c.label}</p>
                  <p className="te-cat-card-value" style={{ color: c.color }}>{fmt(c.value)}</p>
                  <p className="te-cat-card-pct">
                    {safeNum(stats.totalIncome) > 0 ? Math.round((safeNum(c.value) / safeNum(stats.totalIncome)) * 100) : 0}% / meta {c.pct}%
                  </p>
                </div>
              ))}
            </div>
            <div className="te-econ-card">
              <div>
                <div className="te-econ-eyebrow">
                  <Icon name="trending-up" size={13} color={C.cat20} />
                  <span>Economia (Poupança / Dívidas)</span>
                </div>
                <p className="te-econ-value">{fmt(stats.cat20)}</p>
              </div>
              <span className="te-econ-pct">
                {safeNum(stats.totalIncome) > 0 ? Math.round((safeNum(stats.cat20) / safeNum(stats.totalIncome)) * 100) : 0}% / meta 20%
              </span>
            </div>
          </div>
        </div>

        {/* ── COLUNA DIREITA: metas, ranking, transações recentes ── */}
        <div className="te-col">
          {safeNum(stats.totalIncome) > 0 && (
            <Card>
              <h3 className="te-card-title">Progresso das Metas</h3>
              <ProgressBar current={stats.cat50} ideal={stats.ideal50} color={C.cat50} lightColor={C.cat50Light} label="Necessidades (50%)" />
              <ProgressBar current={stats.cat30} ideal={stats.ideal30} color={C.cat30} lightColor={C.cat30Light} label="Desejos (30%)" />
              <ProgressBar current={stats.cat20} ideal={stats.ideal20} color={C.cat20} lightColor={C.cat20Light} label="Economia (20%)" />
            </Card>
          )}

          <RankingBadge ranking={ranking} />

          <div>
            <div className="te-tx-section-head">
              <h3 className="te-card-title" style={{ marginBottom: 0 }}>Transações Recentes</h3>
              {transactions.length > 6 && (
                <button className="te-link-primary" onClick={() => setShowAll(v => !v)}>
                  {showAll ? 'Mostrar menos' : `Ver todas (${transactions.length})`}
                </button>
              )}
            </div>
            {recent.length === 0 ? (
              <Card className="te-empty-card">
                <Icon name="wallet" size={44} color="var(--textMuted)" />
                <p className="te-empty-title">Nenhuma transação</p>
                <p className="te-empty-sub">Clique em + para adicionar</p>
              </Card>
            ) : (
              <div className="te-tx-list">
                {recent.map(tx => <TxItem key={tx.id} tx={tx} onDelete={removeTransaction} onEdit={onEdit} />)}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   TELA: GRÁFICOS
   ═══════════════════════════════════════════════════════════ */

function ChartsScreen() {
  const { C, stats, ranking, adherenceData, transactions } = useApp();

  const barData = [
    { label: 'Necess.', value: stats.cat50, color: C.cat50 },
    { label: 'Desejos', value: stats.cat30, color: C.cat30 },
    { label: 'Economia', value: stats.cat20, color: C.cat20 },
  ];

  const summaryRows = [
    { label: 'Receitas', icon: 'arrow-up-circle', value: stats.totalIncome, color: C.income },
    { label: 'Despesas', icon: 'arrow-down-circle', value: stats.totalExpense, color: C.expense },
    { label: 'Saldo', icon: 'wallet', value: stats.balance, color: safeNum(stats.balance) >= 0 ? C.income : C.expense },
    { label: 'Meta Necessidades', icon: 'home', value: stats.ideal50, color: C.cat50 },
    { label: 'Meta Desejos', icon: 'sparkles', value: stats.ideal30, color: C.cat30 },
    { label: 'Meta Economia', icon: 'trending-up', value: stats.ideal20, color: C.cat20 },
  ];

  return (
    <div className="te-page te-fade-enter">
      <div className="te-page-head">
        <div>
          <h1 className="te-page-title">Gráficos</h1>
          <p className="te-page-subtitle">Visualize sua saúde financeira</p>
        </div>
      </div>

      <div style={{ marginBottom: 20 }}><RankingBadge ranking={ranking} /></div>

      <div className="te-charts-grid" style={{ marginBottom: 20 }}>
        <MonthlyChart transactions={transactions} />
        <AdherenceChart adherenceData={adherenceData} />
      </div>

      <div className="te-charts-grid">
        <Card>
          <h3 className="te-card-title">Gastos por Categoria</h3>
          <BarChart data={barData} />
        </Card>

        <Card>
          <h3 className="te-card-title">Resumo Financeiro</h3>
          {summaryRows.map((r, i) => (
            <div key={i} className="te-summary-row">
              <span className="te-summary-left"><Icon name={r.icon} size={15} color={r.color} /><span>{r.label}</span></span>
              <span className="val" style={{ color: r.color }}>{fmt(r.value)}</span>
            </div>
          ))}
        </Card>
      </div>

      {safeNum(stats.totalIncome) > 0 && (
        <Card style={{ marginTop: 20 }}>
          <h3 className="te-card-title">Ideal vs Real</h3>
          <BarChart data={[
            { label: 'Real 50%', value: stats.cat50, color: C.cat50 },
            { label: 'Ideal 50%', value: stats.ideal50, color: `${C.cat50}66` },
            { label: 'Real 30%', value: stats.cat30, color: C.cat30 },
            { label: 'Ideal 30%', value: stats.ideal30, color: `${C.cat30}66` },
            { label: 'Real 20%', value: stats.cat20, color: C.cat20 },
            { label: 'Ideal 20%', value: stats.ideal20, color: `${C.cat20}66` },
          ]} />
        </Card>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   TELA: HISTÓRICO
   ═══════════════════════════════════════════════════════════ */

function HistoryScreen({ onEdit }) {
  const { transactions, removeTransaction } = useApp();
  const [filter, setFilter] = useState('all');

  const FILTERS = [
    { k: 'all', label: 'Todas' }, { k: 'income', label: 'Receitas' },
    { k: 'expense', label: 'Despesas' }, { k: '50', label: '50%' },
    { k: '30', label: '30%' }, { k: '20', label: '20%' },
  ];

  const filtered = useMemo(() => transactions.filter(t => {
    if (!t) return false;
    if (filter === 'all' || filter === t.type) return true;
    return t.category === filter;
  }), [transactions, filter]);

  return (
    <div className="te-page te-fade-enter">
      <div className="te-page-head">
        <div>
          <h1 className="te-page-title">Histórico</h1>
          <p className="te-page-subtitle">{transactions.length} {transactions.length === 1 ? 'transação' : 'transações'} registradas</p>
        </div>
      </div>

      <div className="te-filters" role="tablist">
        {FILTERS.map(f => (
          <button key={f.k} className={`te-chip ${filter === f.k ? 'active' : ''}`} onClick={() => setFilter(f.k)} role="tab" aria-selected={filter === f.k}>
            {f.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Card className="te-empty-card">
          <Icon name="file-tray" size={48} color="var(--textMuted)" />
          <p className="te-empty-title">Nenhuma transação</p>
          <p className="te-empty-sub">{filter === 'all' ? 'Adicione sua primeira transação' : 'Nenhum resultado neste filtro'}</p>
        </Card>
      ) : (
        <div className="te-tx-list" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))', gap: 10 }}>
          {filtered.map(tx => <TxItem key={tx.id} tx={tx} onDelete={removeTransaction} onEdit={onEdit} />)}
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   TELA: PERFIL
   ═══════════════════════════════════════════════════════════ */

function ProfileScreen() {
  const { C, user, logout, toggleTheme, theme, stats, transactions, showToast } = useApp();

  const summaryRows = [
    { label: 'Receitas', icon: 'arrow-up-circle', value: fmt(stats.totalIncome), color: C.income },
    { label: 'Despesas', icon: 'arrow-down-circle', value: fmt(stats.totalExpense), color: C.expense },
    { label: 'Saldo', icon: 'wallet', value: fmt(stats.balance), color: safeNum(stats.balance) >= 0 ? C.income : C.expense },
  ];

  const handleExport = useCallback(() => {
    try {
      const csv = exportCSV(transactions);
      downloadCSV(csv, `tryease_${getTodayISO()}.csv`);
      showToast('Dados exportados!', 'success');
    } catch (err) {
      showToast('Erro ao exportar dados.', 'error');
    }
  }, [transactions, showToast]);

  const handleLogout = useCallback(() => {
    if (window.confirm('Sair da conta? Seus dados ficam salvos para quando voltar.')) logout();
  }, [logout]);

  const memberSince = user?.createdAt ? fmtDate(user.createdAt.split('T')[0]) : '—';

  return (
    <div className="te-page te-fade-enter" style={{ maxWidth: 1100 }}>
      <h1 className="te-page-title" style={{ marginBottom: 20 }}>Perfil</h1>

      <div className="te-profile-head">
        <div className="te-big-avatar">{(user?.name?.charAt(0) || '?').toUpperCase()}</div>
        <p className="te-profile-name">{user?.name || 'Usuário'}</p>
        <p className="te-profile-email">{user?.email || ''}</p>
        <p className="te-profile-since">Membro desde {memberSince}</p>
      </div>

      <div className="te-dash-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <Card>
          <h3 className="te-card-title">Resumo Financeiro</h3>
          {summaryRows.map((r, i) => (
            <div key={i} className="te-summary-row">
              <span className="te-summary-left"><Icon name={r.icon} size={16} color={r.color} /><span style={{ fontSize: 14 }}>{r.label}</span></span>
              <span className="val" style={{ color: r.color, fontSize: 14 }}>{r.value}</span>
            </div>
          ))}
        </Card>

        <Card>
          <h3 className="te-card-title">Configurações</h3>
          <div className="te-settings-row">
            <span className="te-settings-left"><Icon name="moon" size={16} color="var(--text)" /><span>Tema escuro</span></span>
            <button className={`te-switch ${theme === 'dark' ? 'on' : ''}`} onClick={toggleTheme} role="switch" aria-checked={theme === 'dark'} aria-label="Alternar tema escuro">
              <span className="te-switch-knob" />
            </button>
          </div>
        </Card>
      </div>

      <div className="te-profile-actions" style={{ marginTop: 18 }}>
        {transactions.length > 0 && <Btn label="Exportar dados (CSV)" icon="download" onClick={handleExport} variant="outline" />}
        <Btn label="Sair da conta" icon="log-out" variant="danger" onClick={handleLogout} />
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   NAVEGAÇÃO PRINCIPAL
   Substitui a bottom tab bar do React Navigation por:
   • Navbar fixa no topo (desktop / tablet largo)
   • Bottom tab bar (mobile, <880px) — mantém a posição central
     do botão "+" elevado, igual ao app nativo
   ═══════════════════════════════════════════════════════════ */

const TABS = [
  { key: 'dashboard', label: 'Início', icon: 'home' },
  { key: 'charts', label: 'Gráficos', icon: 'bar-chart' },
  { key: 'history', label: 'Histórico', icon: 'list' },
  { key: 'profile', label: 'Perfil', icon: 'person' },
];

function MainApp() {
  const { user, logout } = useApp();
  const [tab, setTab] = useState('dashboard');
  const [showAdd, setShowAdd] = useState(false);
  const [editingTx, setEditingTx] = useState(null);

  const handleEdit = useCallback((tx) => { setEditingTx(tx); setShowAdd(true); }, []);
  const handleCloseModal = useCallback(() => { setShowAdd(false); setTimeout(() => setEditingTx(null), 300); }, []);
  const handleAdd = useCallback(() => { setEditingTx(null); setShowAdd(true); }, []);

  const renderScreen = () => {
    switch (tab) {
      case 'charts': return <ChartsScreen />;
      case 'history': return <HistoryScreen onEdit={handleEdit} />;
      case 'profile': return <ProfileScreen />;
      default: return <DashboardScreen onEdit={handleEdit} />;
    }
  };

  return (
    <div className="te-app-shell">
      <nav className="te-navbar">
        <div className="te-navbar-brand">
          <TryEaseLogo size={32} />
          <span className="te-navbar-brand-text"><span>Try</span>ease</span>
        </div>
        <div className="te-navbar-links" role="tablist">
          {TABS.map(t => (
            <button
              key={t.key}
              className={`te-nav-item ${tab === t.key ? 'active' : ''}`}
              onClick={() => setTab(t.key)}
              role="tab"
              aria-selected={tab === t.key}
            >
              <Icon name={t.icon} size={17} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <div className="te-navbar-right">
          <button className="te-nav-add-btn" onClick={handleAdd} aria-label="Adicionar transação">
            <Icon name="add" size={22} />
          </button>
          <button className="te-navbar-avatar" title={user?.name} aria-label={`Perfil de ${user?.name || ''}`} onClick={() => setTab('profile')}>
            {(user?.name?.charAt(0) || '?').toUpperCase()}
          </button>
        </div>
      </nav>

      <div style={{ flex: 1 }}>
        {renderScreen()}
      </div>

      {/* Bottom tab bar — visível apenas em telas estreitas (mobile) via CSS */}
      <div className="te-mobile-tabbar" role="tablist">
        {TABS.slice(0, 2).map(t => (
          <button key={t.key} className={`te-mobile-tab-item ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)} role="tab" aria-selected={tab === t.key}>
            <Icon name={t.icon} size={20} />
            <span>{t.label}</span>
            {tab === t.key && <span className="te-mobile-tab-dot" />}
          </button>
        ))}
        <button className="te-mobile-tab-item" onClick={handleAdd} aria-label="Adicionar transação">
          <span className="te-mobile-add-btn"><Icon name="add" size={26} /></span>
        </button>
        {TABS.slice(2).map(t => (
          <button key={t.key} className={`te-mobile-tab-item ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)} role="tab" aria-selected={tab === t.key}>
            <Icon name={t.icon} size={20} />
            <span>{t.label}</span>
            {tab === t.key && <span className="te-mobile-tab-dot" />}
          </button>
        ))}
      </div>

      <AddIncomeModal visible={showAdd} onClose={handleCloseModal} editingTx={editingTx} />
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   SPLASH / ROOT
   ═══════════════════════════════════════════════════════════ */

function SplashScreen({ onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 1400);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div className="te-splash">
      <TryEaseLogo size={88} />
      <p className="te-splash-title"><span>Try</span>ease</p>
      <p className="te-splash-sub">Seu dinheiro, seu controle</p>
    </div>
  );
}

class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { hasError: false, error: null }; }
  static getDerivedStateFromError(error) { return { hasError: true, error }; }
  componentDidCatch(error, info) { console.error('[TryEase] ErrorBoundary:', error, info?.componentStack); }
  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center',
                    justifyContent: 'center', padding: 32, background: 'var(--bg)', textAlign: 'center' }}>
        <Icon name="warning" size={52} color="var(--yellow)" style={{ marginBottom: 16 }} />
        <h2 style={{ color: 'var(--primary)', fontSize: 20, fontWeight: 900, marginBottom: 8 }}>Algo deu errado</h2>
        <p style={{ color: 'var(--textSec)', fontSize: 14, marginBottom: 28, lineHeight: 1.5, maxWidth: 360 }}>
          O aplicativo encontrou um problema inesperado. Seus dados estão seguros.
        </p>
        <button
          onClick={() => this.setState({ hasError: false, error: null })}
          style={{ background: 'var(--accent)', borderRadius: 14, padding: '14px 32px', border: 'none', color: 'var(--bg)', fontWeight: 900, fontSize: 15 }}
        >
          Tentar novamente
        </button>
      </div>
    );
  }
}

function Root() {
  const { user, loading } = useApp();
  const [showSplash, setShowSplash] = useState(true);

  if (loading) {
    return (
      <div className="te-loading-screen">
        <div className="te-spinner" />
        <p>Carregando...</p>
      </div>
    );
  }
  if (showSplash) return <SplashScreen onDone={() => setShowSplash(false)} />;
  return user ? <MainApp /> : <AuthFlow />;
}

function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <Root />
      </AppProvider>
    </ErrorBoundary>
  );
}

/* ═══════════════════════════════════════════════════════════
   BOOT
   ═══════════════════════════════════════════════════════════ */

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
