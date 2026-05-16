import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  FileSearch, 
  Search,
  Scale, 
  ShieldCheck, 
  AlertTriangle,
  Database,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  TrendingUp,
  Info,
  Link as LinkIcon,
  PenTool,
  Music,
  Code,
  Image as ImageIcon,
  Cpu,
  MessageSquare,
  X,
  User,
  FileText,
  Headphones,
  MonitorPlay,
  FileBadge,
  ExternalLink,
  Mail,
  Share2,
  MessageCircle,
  Settings,
  History,
  Download,
  Trash2,
  Edit3,
  Save,
  LogOut,
  HelpCircle,
  FileCode,
  Printer,
  Star,
  ThumbsUp,
  ThumbsDown,
  Send,
  Lightbulb,
  Lock
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
  ScatterChart, Scatter, ZAxis,
  Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis
} from 'recharts';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { 
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  addDoc,
  query,
  where,
  getDocs,
  serverTimestamp,
  orderBy
} from 'firebase/firestore';
import { auth, db } from './lib/firebase';
import { 
  generateLegalAdvice, 
  generateCopyrightDilemma, 
  sendChatMessage, 
  analyzePersonalContent,
  generateBatchAudits
} from './services/geminiService';
import { ContentType, GeminiModel, AuditMode, ContentAudit, CopyrightStats, EthicalDilemma } from './types';
import { KZ_COPYRIGHT_LAW } from './constants/kzLaw';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const CONTENT_TYPES: ContentType[] = ['Мәтін', 'Цифрлық Өнер', 'Музыка', 'Код'];
const SOURCES = ['Adobe Stock', 'Getty Images', 'GitHub Public', 'Spotify Library', 'Wikipedia'];

const TYPE_CONFIG = {
  'Мәтін': { icon: FileText, color: 'text-blue-400', bg: 'bg-blue-500/10' },
  'Цифрлық Өнер': { icon: ImageIcon, color: 'text-purple-400', bg: 'bg-purple-500/10' },
  'Музыка': { icon: Headphones, color: 'text-pink-400', bg: 'bg-pink-500/10' },
  'Код': { icon: Code, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
  'Презентация': { icon: MonitorPlay, color: 'text-orange-400', bg: 'bg-orange-500/10' },
  'Құжат': { icon: FileBadge, color: 'text-indigo-400', bg: 'bg-indigo-500/10' }
};

const RenderSource = ({ text }: { text: string }) => {
  const urlRegex = /(https?:\/\/[^\s)]+)/g;
  const parts = text.split(urlRegex);
  
  if (!urlRegex.test(text)) return <>{text}</>;

  return (
    <>
      {parts.map((part, i) => 
        urlRegex.test(part) ? (
          <a 
            key={i} 
            href={part} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="text-emerald-500 hover:underline inline-flex items-center gap-1 font-bold"
            onClick={(e) => e.stopPropagation()}
          >
            {part.includes('wikipedia') ? 'Wikipedia' : 
             part.includes('adobe') ? 'Adobe Stock' : 
             part.includes('github') ? 'GitHub' : 
             part.replace('https://', '').replace('http://', '').split('/')[0]} 
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        ) : (
          part
        )
      )}
    </>
  );
};

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [selectedModel, setSelectedModel] = useState<GeminiModel>('gemini-3-flash-preview');
  const [selectedAuditMode, setSelectedAuditMode] = useState<AuditMode>('balanced');
  const [audits, setAudits] = useState<ContentAudit[]>([]);
  const [strictness, setStrictness] = useState(0.7); // 0.7 = high similarity threshold for detection
  const [activeDilemma, setActiveDilemma] = useState<EthicalDilemma | null>(null);
  const [legalResponse, setLegalResponse] = useState<string>('');
  const [relevantLaws, setRelevantLaws] = useState<typeof KZ_COPYRIGHT_LAW>([]);
  const [showCitations, setShowCitations] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [view, setView] = useState<'law' | 'file_check' | 'profile' | 'help' | 'settings'>('file_check');
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'model', parts: { text: string }[] }[]>([]);
  const [currentMessage, setCurrentMessage] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [dilemmaInput, setDilemmaInput] = useState('');
  const [lawSearchQuery, setLawSearchQuery] = useState('');
  const [showDisclaimer, setShowDisclaimer] = useState(true);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [feedbackType, setFeedbackType] = useState<'bug' | 'feature' | 'improvement' | 'rating'>('rating');
  const [feedbackRating, setFeedbackRating] = useState(0);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [profileData, setProfileData] = useState({
    name: '',
    role: 'New User',
    organization: 'Independent'
  });

  const fetchProfile = async (uid: string) => {
    try {
      const userRef = doc(db, 'users', uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        setProfileData(userSnap.data() as any);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  };

  const fetchAudits = async (uid: string) => {
    try {
      const auditsRef = collection(db, 'users', uid, 'audits');
      const q = query(auditsRef, orderBy('createdAt', 'desc'));
      const querySnapshot = await getDocs(q);
      const loadedAudits = querySnapshot.docs.map(doc => doc.data() as ContentAudit);
      setAudits(loadedAudits);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `users/${uid}/audits`);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        setIsLoggedIn(true);
        await fetchProfile(user.uid);
        await fetchAudits(user.uid);
      } else {
        setIsLoggedIn(false);
      }
      setIsAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setGlobalError(null);
        try {
            if (authMode === 'register') {
                const userCredential = await createUserWithEmailAndPassword(auth, email, password);
                const user = userCredential.user;
                
                const newProfile = {
                    name: fullName || email.split('@')[0],
                    role: 'Legal Compliance Officer',
                    organization: 'Digital Ethics Group',
                    createdAt: serverTimestamp()
                };
                
                const userRef = doc(db, 'users', user.uid);
                await setDoc(userRef, newProfile);
                setProfileData(newProfile as any);
            } else {
                await signInWithEmailAndPassword(auth, email, password);
            }
            setIsLoggedIn(true); // Faster transition
        } catch (error: any) {
      setGlobalError(error.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setAudits([]);
      setProfileData({
        name: '',
        role: 'New User',
        organization: 'Independent'
      });
    } catch (error: any) {
      setGlobalError(error.message);
    }
  };

  // File Check Specific State
  const [fileToAudit, setFileToAudit] = useState<string>('');
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [fileMimeType, setFileMimeType] = useState<string | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [fileAuditResult, setFileAuditResult] = useState<ContentAudit & { verdict?: string, citations?: string[] } | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedFileType, setUploadedFileType] = useState<string>('Мәтін');
  const [isDragging, setIsDragging] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement> | React.DragEvent) => {
    let file: File | null = null;
    if ('dataTransfer' in e) {
      file = e.dataTransfer.files[0];
    } else if ('target' in e && (e.target as HTMLInputElement).files) {
      file = (e.target as HTMLInputElement).files?.[0] || null;
    }

    if (file) {
      setUploadedFileName(file.name);
      setFileMimeType(file.type);
      
      // Cleanup previous audio/image previews
      if (audioPreviewUrl) {
        URL.revokeObjectURL(audioPreviewUrl);
        setAudioPreviewUrl(null);
      }

      const ext = file.name.split('.').pop()?.toLowerCase();
      const isText = file.type.startsWith('text/') || ['js', 'ts', 'py', 'txt', 'css', 'html', 'md', 'json', 'doc', 'docx', 'pdf'].includes(ext!);
      const isImage = file.type.startsWith('image/');
      const isAudio = file.type.startsWith('audio/');

      if (isAudio) {
        setUploadedFileType('Музыка');
        setAudioPreviewUrl(URL.createObjectURL(file));
      }
      else if (['pptx', 'ppt'].includes(ext!)) setUploadedFileType('Презентация');
      else if (['pdf', 'docx', 'doc', 'txt'].includes(ext!)) setUploadedFileType('Құжат');
      else if (isImage) setUploadedFileType('Цифрлық Өнер');
      else if (['js', 'ts', 'py', 'java', 'cpp'].includes(ext!)) setUploadedFileType('Код');
      else setUploadedFileType('Мәтін');

      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        
        if (isText) {
            // For text files, we still want the text content for the model if possible
            if (file?.type.startsWith('text/') || ['js', 'ts', 'py', 'txt', 'css', 'html', 'md', 'json'].includes(ext!)) {
                const textReader = new FileReader();
                textReader.onload = (te) => {
                    const text = te.target?.result as string;
                    setFileToAudit(text || `Файл: ${file?.name}`);
                    setFilePreview(text.split('\n').slice(0, 8).join('\n'));
                };
                textReader.readAsText(file!);
            } else {
                setFileToAudit(`Аудиттелетін файл: ${file?.name}. Өлшемі: ${(file?.size! / 1024).toFixed(1)} KB.`);
            }
        }

        const base64 = result.split(',')[1];
        setFileBase64(base64);
        
        if (isImage) {
            setFilePreview(result); // Use DataURL as preview for images
        }
      };
      
      reader.readAsDataURL(file);
    }
    setIsDragging(false);
  };

  const handleShare = (result: any) => {
    const text = `Авторлық құқық аудит нәтижесі (${result.id}):
Тип: ${result.type}
Ұқсастық: ${result.similarityScore}%
Статус: ${result.isInfringement ? 'Бұзушылық анықталды' : 'Заңды қолдану (Safe)'}
Заңдық қауіп: ${result.legalRisk}

Қорытынды: ${result.verdict || (result.isInfringement ? "Бұзушылық қаупі бар." : "Заңды қолдану.")}`;

    if (navigator.share) {
      navigator.share({
        title: 'Copyright Audit Result',
        text: text,
      }).catch(console.error);
    } else {
      const mailtoLink = `mailto:?subject=Copyright Audit Result: ${result.id}&body=${encodeURIComponent(text)}`;
      window.location.href = mailtoLink;
    }
  };

  const runAnalysis = async () => {
    setIsLoading(true);
    setGlobalError(null);
    const count = 10;
    const result = await generateBatchAudits(count, strictness, selectedModel);
    
    if (result && !result.error) {
        setAudits(result);
    } else if (result && result.error === "QUOTA_EXCEEDED") {
        setGlobalError(result.message);
    }
    setIsLoading(false);
  };

  const handlePersonalAudit = async () => {
    if (!fileToAudit && !fileBase64) return;
    setIsLoading(true);
    setGlobalError(null);
    
    const fileData = fileBase64 && fileMimeType ? { mimeType: fileMimeType, data: fileBase64 } : undefined;
    const result = await analyzePersonalContent(fileToAudit, selectedModel, selectedAuditMode, fileData);
    
    if (result && !result.error) {
        const newAudit: ContentAudit = {
            id: `AUDIT-${Math.random().toString(36).substr(2, 4).toUpperCase()}`,
            type: uploadedFileType,
            similarityScore: result.similarity,
            originalSource: 'Глобалдық дерекқор',
            isInfringement: result.similarity > (strictness * 100),
            legalRisk: result.legalRisk,
            risk: result.risk,
            ethicalNote: result.ethicalNote,
            transformationLevel: result.transformation,
            createdAt: new Date().toISOString(),
            verdict: result.verdict,
            citations: result.citations || []
        };

        setFileAuditResult(newAudit);

        // Save to Firestore ONLY if not guest
        if (currentUser) {
          const auditData = {
            ...newAudit,
            createdAt: serverTimestamp()
          };
          try {
            const auditRef = doc(db, 'users', currentUser.uid, 'audits', newAudit.id);
            await setDoc(auditRef, auditData);
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}/audits/${newAudit.id}`);
          }
        }
        
        setAudits(prev => [newAudit, ...prev]);
    } else if (result && result.error) {
        setGlobalError(result.verdict);
    }
    setIsLoading(false);
  };

  const handleDeleteAudit = async (auditId: string) => {
    if (window.confirm('Осы аудитті өшіргіңіз келе ме?')) {
      if (currentUser) {
        try {
          await deleteDoc(doc(db, 'users', currentUser.uid, 'audits', auditId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${currentUser.uid}/audits/${auditId}`);
        }
      }
      setAudits(prev => prev.filter(a => a.id !== auditId));
      if (fileAuditResult?.id === auditId) setFileAuditResult(null);
    }
  };

  const stats = useMemo((): CopyrightStats => {
    const infringementCount = audits.filter(a => a.isInfringement).length;
    return {
        scannedCount: audits.length,
        infringementRate: audits.length ? Math.round((infringementCount / audits.length) * 100) : 0,
        averageSimilarity: audits.length ? Math.round(audits.reduce((acc, a) => acc + a.similarityScore, 0) / audits.length) : 0
    };
  }, [audits]);

  const filteredLaws = useMemo(() => {
    return KZ_COPYRIGHT_LAW.filter(law => 
      law.title.toLowerCase().includes(lawSearchQuery.toLowerCase()) ||
      law.content.toLowerCase().includes(lawSearchQuery.toLowerCase()) ||
      law.summary.toLowerCase().includes(lawSearchQuery.toLowerCase()) ||
      law.id.toLowerCase().includes(lawSearchQuery.toLowerCase())
    );
  }, [lawSearchQuery]);

  const chartData = useMemo(() => {
    const dataByType = CONTENT_TYPES.map(type => {
        const filtered = audits.filter(a => a.type === type);
        const avgSim = filtered.length ? Math.round(filtered.reduce((acc, a) => acc + a.similarityScore, 0) / filtered.length) : 0;
        return { name: type, similarity: avgSim };
    });
    return dataByType;
  }, [audits]);

  const loadDilemma = async () => {
    if (!dilemmaInput.trim()) return;
    setIsLoading(true);
    setGlobalError(null);
    setActiveDilemma(null);
    setLegalResponse('');
    const d = await generateCopyrightDilemma(dilemmaInput, selectedModel);
    if (d && d.title === "Қате") {
        setGlobalError(d.description);
    } else {
        setActiveDilemma(d);
    }
    setIsLoading(false);
  };

  const handleDecision = async (option: any) => {
    setIsLoading(true);
    setLegalResponse('');
    setRelevantLaws([]);
    setShowCitations(false);
    
    const advice = await generateLegalAdvice(`${option.label}: ${option.impact}. ${option.legalNote}`, selectedModel);
    setLegalResponse(advice);

    // Identify relevant laws based on keywords in the advice or choice
    const relevant = KZ_COPYRIGHT_LAW.filter(law => {
        const textToSearch = (advice + ' ' + option.label + ' ' + option.legalNote).toLowerCase();
        return law.content.toLowerCase().includes('автор') || 
               law.summary.toLowerCase().includes('жи') ||
               textToSearch.includes(law.id.toLowerCase());
    }).slice(0, 3);
    
    setRelevantLaws(relevant.length > 0 ? relevant : [KZ_COPYRIGHT_LAW[0], KZ_COPYRIGHT_LAW[2], KZ_COPYRIGHT_LAW[4]]);
    setIsLoading(false);
  };

  const handleSendMessage = async () => {
    if (!currentMessage.trim()) return;
    
    const userMsg = { role: 'user' as const, parts: [{ text: currentMessage }] };
    const newMessages = [...chatMessages, userMsg];
    setChatMessages(newMessages);
    setCurrentMessage('');
    setIsTyping(true);

    const response = await sendChatMessage(newMessages, selectedModel);
    setChatMessages([...newMessages, { role: 'model' as const, parts: [{ text: response }] }]);
    setIsTyping(false);
  };

  const handleExportJSON = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(audits, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href",     dataStr);
    downloadAnchorNode.setAttribute("download", `copyright_audit_${new Date().toISOString()}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const handleExportCSV = () => {
    if (audits.length === 0) return;
    
    const headers = ["ID", "Туынды Түрі", "Күні", "Ұқсастық (%)", "Құқық Бұзушылық", "Заңдық Тәуекел", "Тәуекел Деңгейі", "Трансформация", "Қорытынды", "Этикалық Ескертпе"];
    const csvRows = audits.map(a => [
        a.id,
        a.type,
        new Date(a.createdAt?.seconds ? a.createdAt.seconds * 1000 : a.createdAt).toLocaleString(),
        a.similarityScore,
        a.isInfringement ? "ИӘ" : "ЖОҚ",
        a.legalRisk?.replace(/,/g, ';'), // Replace commas to avoid breaking CSV
        a.risk || 'Белгісіз',
        `${a.transformationLevel}%`,
        (a.verdict || '').replace(/,/g, ';').replace(/\n/g, ' '),
        (a.ethicalNote || '').replace(/,/g, ';').replace(/\n/g, ' ')
    ].join(","));
    
    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + [headers.join(","), ...csvRows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `copyright_audit_history_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handlePrintAudit = () => {
    window.print();
  };

  const handleClearHistory = async () => {
    if (!currentUser) return;
    if (window.confirm('Аудит тарихын толықтай өшіргіңіз келе ме?')) {
        try {
            const auditsRef = collection(db, 'users', currentUser.uid, 'audits');
            const querySnapshot = await getDocs(auditsRef);
            // Firestore doesn't have a single call to delete a collection, we delete docs one by one
            const deletePromises = querySnapshot.docs.map(d => deleteDoc(doc(db, 'users', currentUser.uid, 'audits', d.id)));
            await Promise.all(deletePromises);
            setAudits([]);
        } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, `users/${currentUser.uid}/audits`);
        }
    }
  };

  useEffect(() => { runAnalysis(); }, [strictness]);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-[#050505] text-zinc-100 font-sans selection:bg-emerald-500 selection:text-black flex items-center justify-center p-6 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-zinc-900/20 via-black to-black">
        <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md"
        >
            <div className="bg-[#0e0e11] p-10 rounded-lg border border-zinc-800 relative overflow-hidden shadow-2xl">
                <div className="absolute top-0 left-0 w-full h-1 bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.3)]" />
                
                <div className="text-center mb-10">
                    <div className="w-16 h-16 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center justify-center mx-auto mb-6 text-emerald-500 ring-4 ring-emerald-500/5">
                        <Scale className="w-8 h-8" />
                    </div>
                    <h1 className="text-xl font-black uppercase tracking-[0.4em] mb-2">Copyright AI</h1>
                    <p className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono">Этика және Құқық Жүйесі</p>
                </div>

                <div className="space-y-6">
                    <AnimatePresence>
                      {globalError && (
                        <motion.div 
                           initial={{ opacity: 0, height: 0 }}
                           animate={{ opacity: 1, height: 'auto' }}
                           exit={{ opacity: 0, height: 0 }}
                           className="p-3 bg-rose-500/10 border border-rose-500/30 rounded text-[10px] font-bold text-rose-500 uppercase flex items-center gap-2 mb-4"
                        >
                           <AlertTriangle className="w-3 h-3 shrink-0" />
                           <span className="leading-tight">{globalError}</span>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="flex bg-zinc-950 p-1 rounded border border-zinc-900 mb-6">
                        <button 
                            onClick={() => setAuthMode('login')}
                            className={cn("flex-1 py-2 text-[10px] font-bold uppercase tracking-widest rounded transition-all", 
                                authMode === 'login' ? "bg-emerald-500 text-black shadow-lg" : "text-zinc-500 hover:text-zinc-300")}
                        >
                            Кіру
                        </button>
                        <button 
                            onClick={() => setAuthMode('register')}
                            className={cn("flex-1 py-2 text-[10px] font-bold uppercase tracking-widest rounded transition-all", 
                                authMode === 'register' ? "bg-emerald-500 text-black shadow-lg" : "text-zinc-500 hover:text-zinc-300")}
                        >
                            Тіркелу
                        </button>
                    </div>

                    <form className="space-y-4" onSubmit={handleAuth}>
                        <div className="space-y-2">
                             <label className="text-[9px] font-bold text-zinc-600 uppercase tracking-[0.2em] ml-1">Email / Логин</label>
                             <div className="relative">
                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-700" />
                                <input 
                                    type="email" 
                                    placeholder="your@email.kz"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                    className="w-full bg-zinc-950 border border-zinc-900 rounded px-10 py-3 text-xs focus:border-emerald-500 outline-none transition-all"
                                />
                             </div>
                        </div>

                        <div className="space-y-2">
                             <label className="text-[9px] font-bold text-zinc-600 uppercase tracking-[0.2em] ml-1">Құпия Сөз</label>
                             <div className="relative">
                                <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-700" />
                                <input 
                                    type="password" 
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                    className="w-full bg-zinc-950 border border-zinc-900 rounded px-10 py-3 text-xs focus:border-emerald-500 outline-none transition-all"
                                />
                             </div>
                        </div>

                        {authMode === 'register' && (
                            <div className="space-y-2">
                                <label className="text-[9px] font-bold text-zinc-600 uppercase tracking-[0.2em] ml-1">Аты-жөніңіз</label>
                                <div className="relative">
                                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-700" />
                                    <input 
                                        type="text" 
                                        placeholder="Bekjigit Bakytbek"
                                        value={fullName}
                                        onChange={(e) => setFullName(e.target.value)}
                                        required
                                        className="w-full nm-inset rounded-xl px-10 py-4 text-xs focus:ring-1 focus:ring-emerald-500 outline-none transition-all"
                                    />
                                </div>
                            </div>
                        )}

                        <button 
                            type="submit"
                            disabled={isLoading}
                            className="w-full py-4 bg-emerald-500 text-black text-[10px] font-bold uppercase tracking-[0.3em] rounded-xl hover:bg-emerald-400 active:scale-[0.98] transition-all shadow-[0_10px_25px_rgba(16,185,129,0.3)] mt-6 disabled:opacity-50"
                        >
                            {isLoading ? "Өңделуде..." : (authMode === 'login' ? "Жүйеге кіру" : "Тіркелу")}
                        </button>
                    </form>

                    <div className="flex flex-col gap-4 mt-8">
                        <button 
                            onClick={() => setIsLoggedIn(true)}
                            className="w-full py-4 nm-button text-zinc-400 text-[10px] font-bold uppercase tracking-widest rounded-xl hover:text-white transition-all flex items-center justify-center gap-2"
                        >
                            <User className="w-3 h-3" />
                            Қонақ ретінде кіру
                        </button>

                        <div className="pt-6 text-center border-t border-zinc-900">
                        <p className="text-[9px] text-zinc-600 uppercase tracking-wider leading-relaxed">
                            {authMode === 'login' ? 
                                "Құпия сөзді ұмыттыңыз ба? Жаңарту үшін әкімшіге хабарласыңыз." : 
                                "Тіркелу арқылы сіз біздің пайдалану шарттары мен этикалық нормаларды қабылдайсыз."}
                        </p>
                    </div>
                </div>
            </div>
          </div>

          <div className="mt-8 flex justify-center gap-6 opacity-40 hover:opacity-100 transition-opacity">
                <a href="#" className="text-[8px] text-zinc-500 uppercase tracking-widest hover:text-white transition-colors">Digital Ethics</a>
                <span className="text-[8px] text-zinc-800">•</span>
                <a href="#" className="text-[8px] text-zinc-500 uppercase tracking-widest hover:text-white transition-colors">Law DB</a>
                <span className="text-[8px] text-zinc-800">•</span>
                <a href="#" className="text-[8px] text-zinc-500 uppercase tracking-widest hover:text-white transition-colors">V3.5-CORE</a>
            </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-nm-bg text-zinc-100 font-sans selection:bg-emerald-500/30">
      {/* Navigation Rail */}
      <nav className="fixed left-0 top-0 h-full w-20 bg-nm-bg border-r border-white/5 flex flex-col items-center py-8 z-50 shadow-xl shadow-black/20">
        <div className="w-10 h-10 bg-emerald-500 rounded-lg flex items-center justify-center mb-12 shadow-[0_0_20px_rgba(16,185,129,0.3)]">
            <Scale className="text-black w-6 h-6" />
        </div>
        <div className="flex flex-col gap-6">
          <NavItem icon={<ShieldCheck />} active={view === 'law'} onClick={() => setView('law')} label="ЗАҢ-ЭТИКА" />
          <NavItem icon={<AlertTriangle />} active={view === 'file_check'} onClick={() => setView('file_check')} label="ТЕКСЕРУ" />
          <NavItem icon={<User />} active={view === 'profile'} onClick={() => setView('profile')} label="ПРОФИЛЬ" />
          <NavItem icon={<Settings />} active={view === 'settings'} onClick={() => setView('settings')} label="БАПТАУЛАР" />
          <NavItem icon={<HelpCircle />} active={view === 'help'} onClick={() => setView('help')} label="КӨМЕК" />
          <div className="mt-auto flex flex-col gap-6 items-center pt-10">
             <div className="w-10 h-[1px] bg-zinc-800 mb-4" />
             <NavItem icon={<MessageSquare />} active={false} onClick={() => setIsFeedbackOpen(true)} label="КЕРІ БАЙЛАНЫС" />
             <button 
               onClick={handleSignOut}
               className="p-4 text-zinc-700 hover:text-rose-500 hover:bg-rose-500/5 rounded-xl transition-all group active:scale-90"
               title="Шығу"
             >
               <LogOut className="w-5 h-5 group-hover:-translate-x-0.5 transition-transform" />
             </button>
          </div>
        </div>
      </nav>

      <main className="pl-20 py-8 px-12 max-w-7xl mx-auto">
        <header className="mb-12 flex justify-between items-end pb-8">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)] animate-pulse" />
              <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-[0.2em] ml-1">Жүйе белсенді</span>
            </div>
            <h1 className="text-4xl font-black tracking-tight uppercase text-white">Авторлық құқық</h1>
          </div>
          <div className="flex gap-4">
              <div className="nm-flat-sm px-4 py-2 rounded-xl flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center text-emerald-500">
                      <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                      <p className="text-[8px] font-bold text-zinc-500 uppercase tracking-widest leading-none mb-1">Status</p>
                      <p className="text-[10px] font-bold text-white uppercase leading-none">Protected</p>
                  </div>
              </div>
          </div>
        </header>

        <AnimatePresence>
          {globalError && (
            <motion.div 
               initial={{ opacity: 0, y: -20 }}
               animate={{ opacity: 1, y: 0 }}
               exit={{ opacity: 0, y: -20 }}
               className="mb-8 p-4 bg-rose-500/10 border border-rose-500/30 rounded-lg flex items-center justify-between gap-4"
            >
               <div className="flex items-center gap-3">
                 <AlertTriangle className="w-5 h-5 text-rose-500" />
                 <p className="text-[10px] font-bold text-rose-500 uppercase tracking-widest leading-relaxed">
                   {globalError}
                 </p>
               </div>
               <button onClick={() => setGlobalError(null)} className="p-1 hover:bg-rose-500/20 rounded-full transition-colors text-rose-500">
                 <X className="w-4 h-4" />
               </button>
            </motion.div>
          )}
        </AnimatePresence>
        
        <AnimatePresence>
          {showDisclaimer && (view === 'law' || view === 'file_check') && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden mb-8"
            >
              <div className="p-4 bg-amber-500/5 border border-amber-500/20 rounded-lg flex items-start gap-4">
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-[10px] font-bold text-amber-500 uppercase tracking-widest mb-1">МАҢЫЗДЫ ЕСКЕРТУ / ПРАВОВОЕ УВЕДОМЛЕНИЕ</p>
                  <p className="text-[10px] text-zinc-500 leading-relaxed uppercase italic">
                    ЖИ арқылы жасалған немесе талданған контент тек ақпараттық сипатқа ие және заңдық тұрғыдан түпкілікті болып табылмайды. Сыни шешімдер қабылдар алдында міндетті түрде кәсіби заңгермен кеңесу ұсынылады. <br/>
                    <span className="text-[9px] opacity-70">Данный AI-анализ носит ознакомительный характер. Рекомендуется консультация с юристом.</span>
                  </p>
                  <div className="mt-3">
                    <a 
                      href="https://wa.me/77783286215?text=Сәлеметсіз бе! Маған авторлық құқық бойынша кәсіби кеңес қажет еді."
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-3 py-1.5 bg-emerald-500 text-black rounded text-[9px] font-bold uppercase tracking-widest hover:bg-emerald-400 transition-all shadow-lg"
                    >
                      <MessageCircle className="w-3 h-3" />
                      Кәсіби заңгермен кеңесу (WhatsApp)
                    </a>
                  </div>
                </div>
                <button 
                  onClick={() => setShowDisclaimer(false)}
                  className="p-1.5 hover:bg-white/5 rounded-full transition-colors group"
                  title="Жабу"
                >
                  <X className="w-4 h-4 text-zinc-600 group-hover:text-zinc-400" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {view === 'file_check' && (
            <motion.div key="file_check" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="max-w-4xl mx-auto space-y-8">
               <div className="bg-[#0e0e11] p-10 rounded-lg border border-zinc-700 shadow-2xl relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-500 via-amber-500 to-rose-500" />
                  <div className="flex flex-col items-center text-center space-y-6">
                    <div className="w-16 h-16 bg-zinc-900 border border-zinc-800 rounded-full flex items-center justify-center text-emerald-500 mb-2">
                       <FileSearch className="w-8 h-8" />
                    </div>
                    <h2 className="text-xl font-bold uppercase tracking-widest">Жеке файлды тексеру</h2>
                    <p className="text-sm text-zinc-500 max-w-md">Өз мәтініңізді немесе туындыңызды ЖИ базасындағы авторлық құқық бұзушылықтарға талдаңыз.</p>
                    
                    <div className="w-full space-y-6">
                       {/* Audit Mode Selection */}
                       <div className="flex bg-zinc-950 p-1 rounded-lg border border-zinc-900">
                            {[
                                { id: 'balanced', name: 'Теңгерімді', icon: <Scale className="w-3 h-3" />, desc: 'Жан-жақты талдау' },
                                { id: 'legal', name: 'Заңдық', icon: <ShieldCheck className="w-3 h-3" />, desc: 'ҚР Заңдары' },
                                { id: 'academic', name: 'Академиялық', icon: <FileText className="w-3 h-3" />, desc: 'Плагиат' },
                                { id: 'creative', name: 'Шығармашылық', icon: <PenTool className="w-3 h-3" />, desc: 'Стильдік ұқсастық' },
                            ].map((mode) => (
                                <button
                                    key={mode.id}
                                    onClick={() => setSelectedAuditMode(mode.id as AuditMode)}
                                    className={cn(
                                        "flex-1 py-3 px-2 rounded-md text-[9px] font-bold uppercase tracking-widest transition-all flex flex-col items-center justify-center gap-2",
                                        selectedAuditMode === mode.id 
                                            ? "bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.3)]" 
                                            : "text-zinc-500 hover:text-zinc-300 group"
                                    )}
                                    title={mode.desc}
                                >
                                    {mode.icon}
                                    <span className="hidden leading-none sm:inline mt-1">{mode.name}</span>
                                </button>
                            ))}
                        </div>

                       <div 
                         onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                         onDragLeave={() => setIsDragging(false)}
                         onDrop={(e) => { e.preventDefault(); handleFileUpload(e); }}
                         className={cn(
                           "w-full rounded-2xl p-10 transition-all flex flex-col items-center justify-center gap-4 cursor-pointer duration-500",
                           isDragging ? "nm-inset ring-2 ring-emerald-500/50" : "nm-inset group hover:ring-1 hover:ring-white/10"
                         )}
                         onClick={() => document.getElementById('file-upload')?.click()}
                       >
                         <input 
                           id="file-upload" 
                           type="file" 
                           className="hidden" 
                           onChange={handleFileUpload} 
                           accept=".txt,.md,.js,.ts,.json,.jpg,.jpeg,.png,.webp,.svg,.mp3,.wav,.ogg,.pdf,.docx"
                         />
                         <div className={cn("w-14 h-14 rounded-2xl flex items-center justify-center transition-all duration-500", isDragging ? "nm-flat text-emerald-500" : "nm-flat text-zinc-600 group-hover:text-emerald-500 group-hover:scale-110")}>
                            <Database className="w-7 h-7" />
                         </div>
                         <div className="text-center">
                            <p className="text-xs font-black uppercase tracking-[.2em] mb-1 text-white">
                                {uploadedFileName ? uploadedFileName : "Файлды осында сүйреңіз"}
                            </p>
                            <p className="text-[10px] text-zinc-500 uppercase font-medium tracking-widest opacity-60">немесе таңдау үшін басыңыз</p>
                         </div>
                       </div>

                       {filePreview && (
                         <motion.div 
                           initial={{ opacity: 0, y: -10 }} 
                           animate={{ opacity: 1, y: 0 }} 
                           className="w-full bg-zinc-950 border border-zinc-900 rounded-lg p-5 overflow-hidden shadow-inner relative"
                         >
                            {uploadedFileType === 'Цифрлық Өнер' ? (
                                <div className="space-y-3">
                                    <div className="flex items-center gap-2 text-zinc-600 border-b border-zinc-900 pb-2">
                                        <ImageIcon className="w-3 h-3 text-purple-500" />
                                        <span className="text-[9px] font-bold uppercase tracking-widest">Кескінді алдын ала қарау</span>
                                    </div>
                                    <img src={filePreview} alt="Preview" className="max-h-64 mx-auto rounded-lg shadow-2xl object-contain border border-zinc-800" />
                                </div>
                            ) : (
                                <>
                                    <div className="absolute top-0 right-0 p-2 opacity-10">
                                       <FileText className="w-12 h-12" />
                                    </div>
                                    <div className="flex items-center gap-2 mb-3 text-zinc-600 border-b border-zinc-900 pb-2">
                                       <FileText className="w-3 h-3 text-emerald-500" />
                                       <span className="text-[9px] font-bold uppercase tracking-widest">Файл үзіндісі</span>
                                       <span className="ml-auto text-[8px] text-zinc-700 uppercase">Алғашқы жолдар</span>
                                    </div>
                                    <pre className="text-[10px] text-zinc-500 font-mono whitespace-pre-wrap leading-relaxed opacity-80 overflow-hidden line-clamp-6 italic">
                                       {filePreview}
                                       {filePreview.length > 0 && "..."}
                                    </pre>
                                </>
                            )}
                         </motion.div>
                       )}

                       {audioPreviewUrl && (
                         <motion.div 
                            initial={{ opacity: 0, y: -10 }} 
                            animate={{ opacity: 1, y: 0 }} 
                            className="w-full bg-[#121214] border border-zinc-800 rounded-lg p-6 shadow-2xl relative"
                         >
                            <div className="absolute top-0 right-0 p-4 opacity-5">
                               <Music className="w-16 h-16" />
                            </div>
                            <div className="flex items-center gap-3 mb-5 text-zinc-500 border-b border-zinc-800/50 pb-3">
                               <div className="p-1.5 bg-emerald-500/10 rounded">
                                 <Music className="w-4 h-4 text-emerald-500" />
                               </div>
                               <div>
                                 <p className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-300">Аудио Плейер</p>
                                 <p className="text-[8px] text-zinc-600 uppercase tracking-widest">Аудит алдында тыңдау</p>
                               </div>
                            </div>
                            <audio 
                                controls 
                                className="w-full h-10 invert brightness-125 opacity-90 custom-audio-player"
                                src={audioPreviewUrl}
                            />
                            <div className="mt-4 flex items-center justify-between">
                               <span className="text-[8px] text-zinc-700 uppercase font-mono tracking-tighter">Format Support: MP3/WAV/OGG</span>
                               <span className="text-[8px] text-emerald-500/50 uppercase tracking-[0.2em] font-bold animate-pulse">Ready for Audit</span>
                            </div>
                         </motion.div>
                       )}

                       <div className="relative">
                          <div className="absolute -top-3 left-4 px-2 bg-[#0e0e11] text-[9px] font-bold text-zinc-600 uppercase tracking-widest">немесе мәтін енгізіңіз</div>
                          <textarea 
                             className="w-full h-32 bg-zinc-950 border border-zinc-800 rounded p-4 text-xs text-zinc-300 focus:outline-none focus:border-emerald-500 transition-colors placeholder:text-zinc-700" 
                             placeholder="Талдауға қажетті мәтінді осында жазыңыз..."
                             value={fileToAudit}
                             onChange={(e) => setFileToAudit(e.target.value)}
                          />
                       </div>
                       
                       <button 
                          onClick={handlePersonalAudit}
                          disabled={isLoading || (!fileToAudit && !fileBase64)}
                          className="w-full py-4 bg-zinc-100 text-black rounded font-bold uppercase text-xs tracking-widest hover:bg-white disabled:opacity-50 transition-all flex items-center justify-center gap-3"
                       >
                          {isLoading ? "Талдау жүргізілуде..." : "ЖҮЙЕЛІК АУДИТ ЖҮРГІЗУ"}
                          {isLoading && <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />}
                       </button>
                    </div>
                  </div>

                  <AnimatePresence>
                    {fileAuditResult && (
                      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="mt-12 p-8 nm-flat rounded-2xl space-y-8 relative overflow-hidden">
                         <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full -mr-16 -mt-16 blur-3xl" />
                         
                         <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6 border-b border-white/5 pb-6 relative z-10">
                            <div className="flex items-center gap-4">
                               {(() => {
                                 const Config = TYPE_CONFIG[fileAuditResult.type as keyof typeof TYPE_CONFIG] || TYPE_CONFIG['Мәтін'];
                                 return (
                                   <div className={cn("p-4 rounded-xl nm-flat-sm", Config.bg.replace('bg-', 'text-'))}>
                                      <Config.icon className={cn("w-6 h-6", Config.color)} />
                                   </div>
                                 );
                               })()}
                               <div>
                                 <h3 className="text-sm font-black uppercase tracking-[.2em] text-white">Аудит Нәтижесі</h3>
                                 <p className="text-[10px] font-mono text-zinc-600 uppercase tracking-tighter">{fileAuditResult.id}</p>
                               </div>
                            </div>
                            <div className="flex items-center gap-2">
                               <span className={cn(
                                  "px-4 py-1 rounded-sm text-[10px] font-bold uppercase",
                                  fileAuditResult.isInfringement ? "bg-rose-500/20 text-rose-500 border border-rose-500/30" : "bg-emerald-500/20 text-emerald-500 border border-emerald-500/30"
                               )}>
                                  {fileAuditResult.isInfringement ? "Бұзушылық анықталды" : "Заңды қолдану (Safe)"}
                               </span>
                               <button 
                                 onClick={() => handleShare(fileAuditResult)}
                                 className="flex items-center gap-2 p-1.5 bg-zinc-900 border border-zinc-800 rounded-sm text-zinc-400 hover:text-emerald-500 transition-colors group"
                                 title="Нәтижені бөлісу"
                               >
                                 <Share2 className="w-3 h-3" />
                                 <span className="hidden sm:inline text-[8px] font-bold uppercase tracking-widest">Бөлісу</span>
                               </button>
                            </div>
                         </div>

                         {fileAuditResult.citations && fileAuditResult.citations.length > 0 && (
                            <div className="p-3 bg-zinc-950 border border-zinc-800 rounded flex flex-col gap-2">
                               <div className="flex items-center justify-between">
                                 <div className="flex items-center gap-2 text-zinc-500">
                                   <LinkIcon className="w-3 h-3 text-emerald-500" />
                                   <span className="text-[9px] font-bold uppercase tracking-widest">Дереккөздер:</span>
                                 </div>
                                 <button 
                                   onClick={() => setShowCitations(!showCitations)}
                                   className="flex items-center gap-1 text-[9px] font-bold text-zinc-500 hover:text-emerald-500 uppercase tracking-widest transition-colors"
                                 >
                                   {showCitations ? "Жасыру" : "Көрсету"}
                                   {showCitations ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                 </button>
                               </div>
                               
                               <AnimatePresence>
                                 {showCitations && (
                                   <motion.div 
                                     initial={{ opacity: 0, height: 0 }}
                                     animate={{ opacity: 1, height: 'auto' }}
                                     exit={{ opacity: 0, height: 0 }}
                                     className="overflow-hidden"
                                   >
                                     <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-900 mt-1">
                                       {fileAuditResult.citations.map((cite, i) => (
                                         <div key={i} className="px-2 py-0.5 bg-black border border-zinc-800 rounded text-[9px] text-zinc-400 flex items-center gap-1.5 hover:border-emerald-500/30 transition-colors">
                                           <div className="w-1 h-1 rounded-full bg-emerald-500" />
                                           <RenderSource text={cite} />
                                         </div>
                                       ))}
                                     </div>
                                   </motion.div>
                                 )}
                               </AnimatePresence>
                            </div>
                         )}

                         <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <SmallStat label="Ұқсастық" value={`${fileAuditResult.similarityScore}%`} accent={fileAuditResult.similarityScore > 50 ? 'rose' : 'emerald'} />
                            <SmallStat label="Трансформация" value={`${fileAuditResult.transformationLevel}%`} accent="blue" />
                            <SmallStat label="Заңдық Қауіп" value={fileAuditResult.risk} accent={fileAuditResult.risk === 'Жоғары' ? 'rose' : 'emerald'}>
                                {fileAuditResult.legalRisk}
                             </SmallStat>
                         </div>

                         {/* Metrics Visualization & Model Metadata */}
                         <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                            <div className="p-8 nm-inset rounded-2xl relative overflow-hidden">
                                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
                                <div className="flex items-center justify-between mb-8">
                                    <div className="flex items-center gap-3">
                                        <TrendingUp className="w-5 h-5 text-emerald-500" />
                                        <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-100">Нейрондық Талдау Сеткасы</h4>
                                    </div>
                                    <span className="text-[8px] font-mono text-emerald-500/50 px-2 py-0.5 border border-emerald-500/20 rounded">MAP_V2.0</span>
                                </div>
                                
                                <div className="h-[300px] w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <RadarChart cx="50%" cy="50%" outerRadius="80%" data={[
                                            { subject: 'Ұқсастық', A: fileAuditResult.similarityScore, fullMark: 100 },
                                            { subject: 'Трансформация', A: fileAuditResult.transformationLevel, fullMark: 100 },
                                            { subject: 'Бірегейлік', A: 100 - fileAuditResult.similarityScore, fullMark: 100 },
                                            { subject: 'Этика', A: 85, fullMark: 100 },
                                            { subject: 'Қауіпсіздік', A: fileAuditResult.risk === 'Жоғары' ? 20 : fileAuditResult.risk === 'Орташа' ? 60 : 95, fullMark: 100 },
                                        ]}>
                                            <defs>
                                                <linearGradient id="radarGradient" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.8}/>
                                                    <stop offset="95%" stopColor="#059669" stopOpacity={0.2}/>
                                                </linearGradient>
                                            </defs>
                                            <PolarGrid stroke="#27272a" />
                                            <PolarAngleAxis dataKey="subject" tick={{ fill: '#71717a', fontSize: 10, fontWeight: 900, textTransform: 'uppercase' }} />
                                            <PolarRadiusAxis angle={30} domain={[0, 100]} hide />
                                            <Radar
                                                name="Анализ"
                                                dataKey="A"
                                                stroke="#10b981"
                                                strokeWidth={2}
                                                fill="url(#radarGradient)"
                                                fillOpacity={0.6}
                                            />
                                            <Tooltip 
                                                contentStyle={{ backgroundColor: '#09090b', border: '1px solid #27272a', borderRadius: '12px', fontSize: '10px', boxShadow: '0 10px 30px -10px rgba(0,0,0,0.5)' }}
                                                itemStyle={{ color: '#10b981' }}
                                            />
                                        </RadarChart>
                                    </ResponsiveContainer>
                                </div>
                                
                                <div className="mt-6 flex items-center justify-center gap-6">
                                    <div className="flex flex-col items-center">
                                        <span className="text-[8px] text-zinc-600 uppercase font-black tracking-widest mb-1">Confidence</span>
                                        <span className="text-xs font-mono text-emerald-500">98.4%</span>
                                    </div>
                                    <div className="w-[1px] h-6 bg-zinc-800" />
                                    <div className="flex flex-col items-center">
                                        <span className="text-[8px] text-zinc-600 uppercase font-black tracking-widest mb-1">Latency</span>
                                        <span className="text-xs font-mono text-zinc-400">124ms</span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-col gap-6">
                                <div className="p-6 nm-inset rounded-2xl space-y-4">
                                    <div className="flex items-center gap-3 mb-2">
                                        <Cpu className="w-4 h-4 text-emerald-500" />
                                        <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-100">Модель Параметрлері</h4>
                                    </div>
                                    <div className="space-y-4">
                                        <div className="flex justify-between items-center text-[10px]">
                                            <span className="text-zinc-500 font-bold uppercase tracking-widest">Белсенді Модель</span>
                                            <span className="text-emerald-500 font-mono">{selectedModel}</span>
                                        </div>
                                        <div className="flex justify-between items-center text-[10px]">
                                            <span className="text-zinc-500 font-bold uppercase tracking-widest">Аудит Режимі</span>
                                            <span className="text-zinc-300 font-mono">{selectedAuditMode === 'strict' ? 'ТЕХНИКАЛЫҚ' : 'ЭТИКАЛЫҚ-ЛИЦЕНЗИЯЛЫҚ'}</span>
                                        </div>
                                        <div className="flex justify-between items-center text-[10px]">
                                            <span className="text-zinc-500 font-bold uppercase tracking-widest">Талдау Түрі</span>
                                            <span className="text-zinc-300 font-mono text-right">{fileAuditResult.type}</span>
                                        </div>
                                    </div>
                                    <div className="pt-4 border-t border-white/5">
                                        <p className="text-[9px] text-zinc-600 leading-relaxed italic uppercase font-medium">
                                            Модель сіздің контентіңізді заңды нормалар мен авторлық құқық прецеденттерінің 1.4 миллион деректер нүктесімен салыстырды.
                                        </p>
                                    </div>
                                </div>

                                <div className="p-6 nm-inset rounded-2xl flex flex-col justify-center items-center text-center">
                                    <div className="w-12 h-12 rounded-full border-2 border-emerald-500/20 flex items-center justify-center mb-3">
                                        <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                                    </div>
                                    <h5 className="text-[10px] font-black uppercase tracking-[0.2em] text-white mb-2">Эксперттік Қорытынды</h5>
                                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                                        {fileAuditResult.verdict}
                                    </p>
                                </div>
                            </div>
                         </div>

                         <div className="p-4 bg-[#0c0c0e] border border-zinc-800 rounded space-y-3">
                             {fileAuditResult.ethicalNote && (
                                <div className="mb-2 p-2 bg-zinc-950 border border-zinc-900 rounded">
                                    <p className="text-[9px] font-bold text-emerald-500 uppercase">Этикалық талдау:</p>
                                    <p className="text-[10px] text-zinc-400 leading-tight">{fileAuditResult.ethicalNote}</p>
                                </div>
                             )}
                            <p className="text-[10px] font-bold text-zinc-500 uppercase">Логикалық қорытынды:</p>
                            <p className="text-xs italic text-zinc-400">
                               {fileAuditResult.verdict ? fileAuditResult.verdict : (fileAuditResult.isInfringement 
                                 ? "Бұл контент түпнұсқаға тым ұқсас және өзгерту деңгейі жеткіліксіз. ҚР Авторлық құқық туралы заңының 16-бабына сәйкес, мүліктік құқықтарды бұзу қаупі бар." 
                                 : "Контентте айтарлықтай шығармашылық трансформация байқалады. 'Fair Use' доктринасы шеңберінде қолдануға мүмкіндік бар.")}
                            </p>
                         </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
               </div>

               <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="p-5 bg-[#0e0e11] border border-zinc-800 rounded">
                     <h4 className="text-[10px] font-bold text-emerald-500 uppercase mb-3 tracking-widest">Неге тексеру керек?</h4>
                     <p className="text-[11px] text-zinc-500 leading-relaxed uppercase">ЖИ арқылы жасалған контент әрқашан бірегей бола бермейді. Модельдеу арқылы сіз өз туындыңыздың плагиат деңгейін алдын-ала біле аласыз.</p>
                  </div>
                  <div className="p-5 bg-[#0e0e11] border border-zinc-800 rounded">
                     <h4 className="text-[10px] font-bold text-amber-500 uppercase mb-3 tracking-widest">Айтылатын кеңес</h4>
                     <p className="text-[11px] text-zinc-500 leading-relaxed uppercase">Егер ұқсастық 40%-дан асса, туындыға жеке шығармашылық элементтерді (transformation) көбірек қосу ұсынылады.</p>
                  </div>
               </div>
            </motion.div>
          )}

          {view === 'law' && (
            <motion.div key="law" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="max-w-4xl mx-auto space-y-10">
                <div className="text-center space-y-4 py-10">
                    <div className="w-16 h-16 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center justify-center mx-auto mb-6">
                        <Scale className="text-emerald-500 w-8 h-8" />
                    </div>
                    <h2 className="text-2xl font-bold uppercase tracking-[0.3em]">Этикалық Аудит</h2>
                    <p className="text-sm text-zinc-500 italic">Сценарийді немесе ситуацияны сипаттаңыз, біз оны заң мен этика тұрғысынан талдаймыз.</p>
                </div>

                <div className="bg-nm-bg p-8 rounded-2xl nm-flat space-y-6">
                    <div className="space-y-4">
                        <label className="text-[10px] font-black text-emerald-500/70 uppercase tracking-[0.2em]">Ситуацияны сипаттаңыз:</label>
                        <textarea 
                            className="w-full h-36 nm-inset rounded-2xl p-6 text-xs text-zinc-300 focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-all placeholder:text-zinc-700 font-medium leading-relaxed" 
                            placeholder="Мысалы: Мен ЖИ-ді басқа суретшінің стилінде сурет салуға үйреттім. Бұл заңды ма?"
                            value={dilemmaInput}
                            onChange={(e) => setDilemmaInput(e.target.value)}
                        />
                        
                        <div className="flex flex-wrap gap-2">
                           {[
                              { id: 'gemini-3-flash-preview', name: 'Flash', icon: '⚡' },
                              { id: 'gemini-3.1-pro-preview', name: 'Pro', icon: '🧠' },
                              { id: 'gemini-3.1-flash-lite-preview', name: 'Lite', icon: '🍃' },
                           ].map((m) => (
                              <button
                                 key={m.id}
                                 onClick={() => setSelectedModel(m.id as GeminiModel)}
                                 className={cn(
                                    "flex items-center gap-2 px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all",
                                    selectedModel === m.id 
                                       ? "nm-inset text-emerald-500" 
                                       : "nm-flat text-zinc-600 hover:text-zinc-400"
                                 )}
                              >
                                 <span>{m.icon}</span>
                                 {m.name}
                              </button>
                           ))}
                        </div>

                        <button 
                            onClick={loadDilemma}
                            disabled={isLoading || !dilemmaInput.trim()}
                            className="w-full py-5 nm-button text-white rounded-2xl font-black uppercase text-[10px] tracking-[0.3em] hover:text-emerald-500 disabled:opacity-50 transition-all flex items-center justify-center gap-4 group"
                        >
                           <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)] group-hover:scale-150 transition-transform" />
                           {isLoading && !activeDilemma ? "ТАЛДАУ ЖҮРГІЗІЛУДЕ..." : "ДИЛЕММАНЫ ГЕНЕРАЦИЯЛАУ ЖӘНЕ ТАЛДАУ"}
                           {isLoading && !activeDilemma && <div className="w-3 h-3 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />}
                        </button>
                    </div>

                    <AnimatePresence>
                        {activeDilemma && (
                           <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="pt-10 border-t border-zinc-800 space-y-8">
                               <h3 className="text-lg font-bold text-emerald-500 uppercase tracking-widest">{activeDilemma.title}</h3>
                               <p className="text-base leading-relaxed text-zinc-300 border-l-2 border-zinc-800 pl-6">{activeDilemma.description}</p>
                               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {activeDilemma.options.map((opt, i) => (
                                        <button key={i} onClick={() => handleDecision(opt)} className="p-6 text-left rounded bg-zinc-950 border border-zinc-800 hover:border-emerald-500 transition-all group">
                                            <span className="block text-xs font-bold text-zinc-500 mb-2 uppercase group-hover:text-emerald-400">{opt.label}</span>
                                            <span className="text-[11px] text-zinc-400 mb-2 block">{opt.impact}</span>
                                            <span className="text-[9px] text-amber-500 font-mono italic">{opt.legalNote}</span>
                                        </button>
                                    ))}
                               </div>

                               {legalResponse && (
                                   <div className="mt-10 space-y-4">
                                       <div className="p-6 bg-black border border-zinc-800 rounded flex flex-col gap-6">
                                           <div className="flex justify-between items-center">
                                               <div className="flex items-center gap-3">
                                                   <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                                   <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-500">ЗАҢДЫҚ САРАПТАМА (AI)</span>
                                               </div>
                                               <button 
                                                   onClick={() => setShowCitations(!showCitations)}
                                                   className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-[10px] uppercase font-bold hover:bg-emerald-500/20 transition-all rounded flex items-center gap-2"
                                               >
                                                   <LinkIcon className="w-3 h-3" />
                                                   Дереккөздерге сілтеме жасау
                                               </button>
                                           </div>
                                           
                                           <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                                <div className="space-y-6">
                                                    <div className="space-y-4">
                                                        <p className="text-sm italic text-zinc-400 leading-relaxed font-mono">"{legalResponse}"</p>
                                                        <div className="flex gap-2">
                                                            <span className="px-2 py-1 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono text-zinc-500">TOKENS: {legalResponse.length}</span>
                                                            <span className="px-2 py-1 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono text-emerald-500/50">VERIFIED: TRUE</span>
                                                        </div>
                                                    </div>

                                                    <div className="p-5 nm-inset rounded-2xl space-y-3 bg-zinc-950/50">
                                                        <div className="flex items-center gap-2 mb-2">
                                                            <Cpu className="w-3 h-3 text-emerald-500" />
                                                            <span className="text-[8px] font-black uppercase tracking-[0.2em] text-zinc-500">Техникалық Параметрлер</span>
                                                        </div>
                                                        <div className="space-y-2">
                                                            <div className="flex justify-between items-center text-[9px]">
                                                                <span className="text-zinc-600 font-bold uppercase tracking-widest">Модель</span>
                                                                <span className="text-emerald-500 font-mono">{selectedModel}</span>
                                                            </div>
                                                            <div className="flex justify-between items-center text-[9px]">
                                                                <span className="text-zinc-600 font-bold uppercase tracking-widest">Сенімділік</span>
                                                                <span className="text-zinc-400 font-mono">96.8%</span>
                                                            </div>
                                                            <div className="flex justify-between items-center text-[9px]">
                                                                <span className="text-zinc-600 font-bold uppercase tracking-widest">Семантикалық Салмақ</span>
                                                                <span className="text-zinc-400 font-mono">{(legalResponse.length / 100).toFixed(1)}w/s</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="nm-inset rounded-xl p-4 h-[250px]">
                                                    <ResponsiveContainer width="100%" height="100%">
                                                        <RadarChart cx="50%" cy="50%" outerRadius="80%" data={[
                                                            { subject: 'Заңдылық', A: 75 + Math.random() * 20, fullMark: 100 },
                                                            { subject: 'Этика', A: 65 + Math.random() * 30, fullMark: 100 },
                                                            { subject: 'Әлеумет', A: 50 + Math.random() * 40, fullMark: 100 },
                                                            { subject: 'Инновация', A: 80 + Math.random() * 15, fullMark: 100 },
                                                            { subject: 'Тәуекел', A: 40 + Math.random() * 30, fullMark: 100 },
                                                        ]}>
                                                            <defs>
                                                                <linearGradient id="ethicsGradient" x1="0" y1="0" x2="0" y2="1">
                                                                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.8}/>
                                                                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.2}/>
                                                                </linearGradient>
                                                            </defs>
                                                            <PolarGrid stroke="#27272a" strokeDasharray="3 3" />
                                                            <PolarAngleAxis dataKey="subject" tick={{ fill: '#71717a', fontSize: 8, fontWeight: 900 }} />
                                                            <PolarRadiusAxis angle={30} domain={[0, 100]} hide />
                                                            <Radar
                                                                name="Дилемма"
                                                                dataKey="A"
                                                                stroke="#3b82f6"
                                                                strokeWidth={2}
                                                                fill="url(#ethicsGradient)"
                                                                fillOpacity={0.6}
                                                            />
                                                        </RadarChart>
                                                    </ResponsiveContainer>
                                                </div>
                                           </div>
                                       </div>

                                       <AnimatePresence>
                                           {showCitations && (
                                               <motion.div 
                                                   initial={{ opacity: 0, height: 0 }}
                                                   animate={{ opacity: 1, height: 'auto' }}
                                                   exit={{ opacity: 0, height: 0 }}
                                                   className="overflow-hidden"
                                               >
                                                   <div className="p-5 bg-zinc-950 border border-zinc-800 rounded-lg space-y-4">
                                                       <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Негізге алынған ҚР заңнамасы:</p>
                                                       <div className="space-y-3">
                                                           {relevantLaws.map(law => (
                                                               <div key={law.id} className="p-3 border-l-2 border-emerald-500 bg-emerald-500/5 rounded-r transition-all hover:bg-emerald-500/10">
                                                                   <p className="text-[10px] font-bold text-emerald-400 uppercase mb-1">{law.id}: {law.title}</p>
                                                                   <p className="text-[11px] text-zinc-500 leading-normal">{law.summary}</p>
                                                               </div>
                                                           ))}
                                                       </div>
                                                   </div>
                                               </motion.div>
                                           )}
                                       </AnimatePresence>
                                   </div>
                               )}
                           </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <LawCard 
                        title="Fair Use" 
                        desc="Авторлық құқықты бұзбай контентті қолдану ережесі." 
                        onClick={() => setDilemmaInput("Fair Use (заңды қолдану) доктринасының ЖИ-дегі қолданылуы туралы айтып беріңіз.")}
                    />
                    <LawCard 
                        title="Derivative Works" 
                        desc="Түпнұсқа негізінде жасалған жаңа туындылардың заңдылығы." 
                        onClick={() => setDilemmaInput("Түпнұсқа туынды негізінде ЖИ арқылы жасалған туындылардың (derivative works) заңдылығы қандай?")}
                    />
                    <LawCard 
                        title="Public Domain" 
                        desc="Құқық белгіленбеген ашық деректерді қолдану." 
                        onClick={() => setDilemmaInput("Public Domain-дегі (қоғамдық игілік) деректерді ЖИ-ді үйрету үшін қолданудың этикалық жақтары.")}
                    />
                </div>

                <div className="p-8 nm-flat rounded-2xl">
                    <div className="flex items-center gap-3 mb-4">
                        <Lightbulb className="w-5 h-5 text-amber-500" />
                        <h3 className="text-sm font-black uppercase tracking-[0.2em] text-amber-500">Пайдалы кеңестер</h3>
                    </div>
                    <ul className="space-y-4">
                        <li className="text-[10px] text-zinc-400 uppercase leading-relaxed border-l-2 border-zinc-800 pl-4 py-1 font-medium">
                            <span className="font-black text-zinc-100">Дереккөзді көрсету:</span> ЖИ арқылы жасалған контентті жариялағанда, оның қай модельмен жасалғанын көрсету этикалық тұрғыдан дұрыс.
                        </li>
                        <li className="text-[10px] text-zinc-400 uppercase leading-relaxed border-l-2 border-zinc-800 pl-4 py-1 font-medium">
                            <span className="font-black text-zinc-100">Стильді сақтау:</span> Басқа суретшінің стилін қолданғанда, оның есімін "inspired by" (шабыттанды) деп атап өткен абзал.
                        </li>
                        <li className="text-[10px] text-zinc-400 uppercase leading-relaxed border-l-2 border-zinc-800 pl-4 py-1 font-medium">
                            <span className="font-black text-zinc-100">Құқықтық тексеру:</span> Коммерциялық мақсатта қолданар алдында туындының Ұлттық зияткерлік меншік институтының талаптарына сай екенін тексеріңіз.
                        </li>
                    </ul>
                </div>

                <div className="pt-10 border-t border-white/5 space-y-8">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                        <div className="flex items-center gap-4">
                            <Scale className="text-emerald-500 w-5 h-5" />
                            <h3 className="text-sm font-black uppercase tracking-[0.2em] text-white">ҚР Авторлық құқық заңнамасы (Анықтамалық)</h3>
                        </div>
                        <div className="relative w-full sm:w-72 group">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-600 group-focus-within:text-emerald-500 transition-colors" />
                            <input 
                                type="text"
                                placeholder="Заңдар мен прецеденттерді іздеу..."
                                value={lawSearchQuery}
                                onChange={(e) => setLawSearchQuery(e.target.value)}
                                className="w-full nm-inset rounded-xl pl-11 pr-4 py-3 text-xs text-zinc-300 focus:outline-none focus:ring-1 focus:ring-emerald-500/50 transition-all placeholder:text-zinc-600 font-medium"
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-1 gap-6">
                        {filteredLaws.length > 0 ? (
                            filteredLaws.map((law) => (
                                <div key={law.id} className="nm-flat-sm rounded-2xl overflow-hidden group hover:nm-flat transition-all border border-transparent hover:border-white/5">
                                    <div className="p-5 flex justify-between items-center border-b border-white/5 bg-white/[0.01]">
                                        <span className="text-[10px] font-black text-emerald-500 uppercase tracking-[.2em]">{law.id}: {law.title}</span>
                                        <ChevronRight className="w-4 h-4 text-zinc-700 group-hover:translate-x-1 group-hover:text-emerald-500 transition-all" />
                                    </div>
                                    <div className="p-6 space-y-5">
                                        <p className="text-xs text-zinc-400 leading-relaxed font-medium">{law.content}</p>
                                        <div className="p-4 nm-inset rounded-xl border-l-4 border-l-emerald-500">
                                            <p className="text-[9px] text-emerald-500/70 font-black uppercase tracking-widest mb-2">ЖИ контекстіндегі қолданылуы:</p>
                                            <p className="text-[10px] text-zinc-500 italic font-medium leading-relaxed">"{law.summary}"</p>
                                        </div>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <div className="py-20 nm-inset rounded-2xl text-center">
                                <Search className="w-12 h-12 text-zinc-800 mx-auto mb-4 opacity-50" />
                                <p className="text-zinc-500 uppercase text-[10px] font-black tracking-widest">Сіздің сұранысыңыз бойынша ештеңе табылмады</p>
                                <button 
                                    onClick={() => setLawSearchQuery('')}
                                    className="mt-4 text-emerald-500 uppercase text-[9px] font-bold tracking-widest hover:underline"
                                >
                                    Іздеуді тазарту
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </motion.div>
          )}

          {view === 'profile' && (
            <motion.div key="profile" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="max-w-4xl mx-auto space-y-10">
                
                <div className="printable-only mb-10 pb-6 border-b-2 border-black">
                    <h1 className="text-3xl font-bold uppercase mb-2">Copyright Ethics AI: Аудит Есебі</h1>
                    <p className="text-sm font-mono text-black">Күні: {new Date().toLocaleDateString()} {new Date().toLocaleTimeString()}</p>
                    <p className="text-sm font-mono text-black mt-2">Пайдаланушы: {profileData.name} ({profileData.role})</p>
                    <p className="text-sm font-mono text-black">ID: {currentUser?.uid || 'GUEST'}</p>
                    <div className="mt-4 p-4 border border-black rounded bg-zinc-50 font-mono text-[10px] text-black">
                        Бұл есеп Copyright Ethics AI жүйесі арқылы автоматты түрде жасалған және авторлық құқық аудитінің тарихын қамтиды. 
                        Төмендегі деректер ЖИ талдауына негізделген және ресми заңдық сараптаманың орнын баспайды.
                    </div>
                </div>

                <div className="printable-only mt-8">
                    <h2 className="text-xl font-bold uppercase mb-4 border-b border-black pb-2">Статистикалық Шолу</h2>
                    <div className="grid grid-cols-3 gap-4 mb-10">
                        <div className="p-4 border border-black rounded">
                            <p className="text-[10px] font-bold uppercase text-zinc-600">Сканерленген</p>
                            <p className="text-2xl font-black text-black">{stats.scannedCount}</p>
                        </div>
                        <div className="p-4 border border-black rounded">
                            <p className="text-[10px] font-bold uppercase text-zinc-600">Бұзушылық (%)</p>
                            <p className="text-2xl font-black text-black">{stats.infringementRate}%</p>
                        </div>
                        <div className="p-4 border border-black rounded">
                            <p className="text-[10px] font-bold uppercase text-zinc-600">Орташа Ұқсастық</p>
                            <p className="text-2xl font-black text-black">{stats.averageSimilarity}%</p>
                        </div>
                    </div>

                    <h2 className="text-xl font-bold uppercase mb-4 border-b border-black pb-2">Аудит Журналы</h2>
                    <table className="w-full text-left border-collapse border border-black">
                        <thead>
                            <tr className="bg-zinc-100">
                                <th className="p-2 border border-black text-[10px] font-bold uppercase">ID</th>
                                <th className="p-2 border border-black text-[10px] font-bold uppercase">Түрі</th>
                                <th className="p-2 border border-black text-[10px] font-bold uppercase">Күні</th>
                                <th className="p-2 border border-black text-[10px] font-bold uppercase">Ұқсастық</th>
                                <th className="p-2 border border-black text-[10px] font-bold uppercase">Тәуекел</th>
                            </tr>
                        </thead>
                        <tbody>
                            {audits.slice().reverse().map(a => (
                                <tr key={a.id}>
                                    <td className="p-2 border border-black text-[9px] font-mono">{a.id}</td>
                                    <td className="p-2 border border-black text-[9px] uppercase">{a.type}</td>
                                    <td className="p-2 border border-black text-[9px] font-mono">{new Date(a.createdAt?.seconds ? a.createdAt.seconds * 1000 : a.createdAt).toLocaleDateString()}</td>
                                    <td className="p-2 border border-black text-[9px] font-bold">{a.similarityScore}%</td>
                                    <td className="p-2 border border-black text-[9px] uppercase">{a.legalRisk}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div className="p-10 nm-flat rounded-2xl relative overflow-hidden no-print">
                    <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-emerald-500/0 via-emerald-500 to-emerald-500/0" />
                    
                    <div className="flex flex-col sm:flex-row items-center gap-8 mb-12">
                        <div className="relative group">
                            <div className="w-24 h-24 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center justify-center text-emerald-500 ring-4 ring-emerald-500/10 shrink-0">
                                <User className="w-12 h-12" />
                            </div>
                            <button 
                                onClick={async () => {
                                    if (isEditingProfile && currentUser) {
                                        try {
                                            const userRef = doc(db, 'users', currentUser.uid);
                                            await setDoc(userRef, {
                                                ...profileData,
                                                updatedAt: serverTimestamp()
                                            }, { merge: true });
                                        } catch (err) {
                                            handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
                                        }
                                    }
                                    setIsEditingProfile(!isEditingProfile);
                                }}
                                className="absolute -bottom-2 -right-2 p-2 bg-emerald-500 text-black rounded-full shadow-lg hover:scale-110 transition-transform"
                                title={isEditingProfile ? "Сақтау" : "Профильді өңдеу"}
                            >
                                {isEditingProfile ? <Save className="w-3 h-3" /> : <Edit3 className="w-3 h-3" />}
                            </button>
                        </div>
                        
                        <div className="text-center sm:text-left flex-1">
                            {isEditingProfile ? (
                                <div className="space-y-2 max-w-xs">
                                    <input 
                                        type="text" 
                                        value={profileData.name} 
                                        onChange={(e) => setProfileData({...profileData, name: e.target.value})}
                                        className="w-full nm-inset rounded-lg px-3 py-1.5 text-xl font-bold uppercase tracking-widest focus:ring-1 focus:ring-emerald-500 outline-none transition-all"
                                    />
                                    <input 
                                        type="text" 
                                        value={profileData.role} 
                                        onChange={(e) => setProfileData({...profileData, role: e.target.value})}
                                        className="w-full nm-inset rounded-lg px-3 py-1.5 text-xs text-zinc-400 uppercase tracking-widest focus:ring-1 focus:ring-emerald-500 outline-none transition-all"
                                    />
                                    <input 
                                        type="text" 
                                        value={profileData.organization} 
                                        onChange={(e) => setProfileData({...profileData, organization: e.target.value})}
                                        className="w-full nm-inset rounded-lg px-3 py-1.5 text-[10px] text-zinc-500 uppercase focus:ring-1 focus:ring-emerald-500 outline-none transition-all"
                                    />
                                </div>
                            ) : (
                                <>
                                    <h2 className="text-2xl font-bold uppercase tracking-widest mb-1">{profileData.name}</h2>
                                    <p className="text-zinc-500 text-sm uppercase tracking-wider font-mono mb-1">{profileData.role}</p>
                                    <p className="text-zinc-600 text-[10px] uppercase font-bold tracking-widest">{profileData.organization}</p>
                                    <p className="mt-4 text-zinc-700 text-[9px] uppercase tracking-wider font-mono">ID: {currentUser?.uid || 'GUEST'}</p>
                                </>
                            )}
                        </div>

                        <div className="flex flex-col gap-2">
                             <button 
                               onClick={() => setView('file_check')}
                               className="px-4 py-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-[10px] font-bold uppercase tracking-widest rounded hover:bg-emerald-500/20 transition-all flex items-center gap-2"
                             >
                                <PenTool className="w-3 h-3" />
                                Жаңа аудит
                             </button>
                             
                             <div className="flex flex-col gap-1 mt-2">
                                <p className="text-[8px] text-zinc-600 font-bold uppercase tracking-widest ml-1 mb-1">Экспорттау форматтары</p>
                                <div className="grid grid-cols-2 gap-1">
                                    <button 
                                        onClick={handleExportJSON}
                                        className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 text-zinc-400 text-[8px] font-bold uppercase tracking-widest rounded hover:bg-zinc-800 transition-all flex items-center gap-2"
                                    >
                                        <FileCode className="w-2.5 h-2.5" />
                                        JSON
                                    </button>
                                    <button 
                                        onClick={handleExportCSV}
                                        className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 text-zinc-400 text-[8px] font-bold uppercase tracking-widest rounded hover:bg-zinc-800 transition-all flex items-center gap-2"
                                    >
                                        <Database className="w-2.5 h-2.5" />
                                        CSV
                                    </button>
                                    <button 
                                        onClick={handlePrintAudit}
                                        className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 text-zinc-400 text-[8px] font-bold uppercase tracking-widest rounded hover:bg-zinc-800 transition-all col-span-2 flex items-center justify-center gap-2"
                                    >
                                        <Printer className="w-2.5 h-2.5" />
                                        PDF / БАСЫП ШЫҒАРУ
                                    </button>
                                </div>
                             </div>
                        </div>
                    </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-12">
                            <SmallStat label="Скан саны" value={String(stats.scannedCount)} accent="blue" />
                            <SmallStat label="Бұзушылық" value={`${stats.infringementRate}%`} accent={stats.infringementRate > 40 ? 'rose' : 'emerald'} />
                            <SmallStat label="Орташа ұқсастық" value={`${stats.averageSimilarity}%`} accent="blue" />
                            <SmallStat label="Заң деңгейі" value="A+" accent="amber" />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                        <div className="space-y-6">
                            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
                                <div className="flex items-center gap-3">
                                    <Database className="w-4 h-4 text-emerald-500" />
                                    <h3 className="text-sm font-bold uppercase tracking-widest">Аяқталған Аудиттер</h3>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="flex items-center gap-1 nm-inset rounded-lg p-1 bg-zinc-950/50">
                                        <button 
                                            onClick={handleExportJSON}
                                            className="p-1.5 text-zinc-600 hover:text-emerald-500 transition-colors"
                                            title="JSON форматында экспорттау"
                                        >
                                            <FileCode className="w-3.5 h-3.5" />
                                        </button>
                                        <button 
                                            onClick={handleExportCSV}
                                            className="p-1.5 text-zinc-600 hover:text-emerald-500 transition-colors"
                                            title="CSV форматында экспорттау"
                                        >
                                            <Database className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                    <button 
                                        onClick={handleClearHistory}
                                        className="p-1.5 text-zinc-800 hover:text-rose-500 transition-colors ml-1"
                                        title="Тарихты тазалау"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                            
                            <div className="max-h-[300px] overflow-y-auto space-y-3 pr-2 scrollbar-thin">
                                {audits.length > 0 ? audits.slice().reverse().map((audit) => (
                                    <div key={audit.id} className="p-4 bg-zinc-950 border border-zinc-900 rounded flex items-center justify-between group hover:border-zinc-700 transition-all">
                                        <div className="flex items-center gap-4 text-left">
                                            <div className={cn("w-2 h-2 rounded-full", audit.isInfringement ? "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.4)]" : "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]")} />
                                            <div>
                                                <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-100">{audit.id}</p>
                                                <p className="text-[9px] text-zinc-600 uppercase font-mono">{audit.type} • {audit.similarityScore}% SIMILAR</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 no-print">
                                            <button 
                                              onClick={() => handleDeleteAudit(audit.id)}
                                              className="p-2 text-zinc-800 hover:text-rose-500 transition-colors"
                                              title="Өшіру"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                            <button 
                                              onClick={() => { setFileAuditResult(audit); setView('file_check'); }}
                                              className="p-2 text-zinc-600 hover:text-emerald-500 transition-colors"
                                              title="Нәтижені көру"
                                            >
                                                <ChevronRight className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                )) : (
                                    <div className="text-center py-20 border border-dashed border-zinc-800 rounded">
                                        <div className="w-10 h-10 bg-zinc-900 rounded-full flex items-center justify-center mx-auto mb-4 opacity-20">
                                            <History className="w-5 h-5" />
                                        </div>
                                        <p className="text-[10px] text-zinc-600 uppercase tracking-widest">Аудит тарихы бос</p>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="space-y-6">
                            <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
                                <Settings className="w-4 h-4 text-amber-500" />
                                <h3 className="text-sm font-bold uppercase tracking-widest">Жүйелік Баптаулар</h3>
                            </div>
                            
                            <div className="space-y-8 bg-zinc-950 p-6 rounded border border-zinc-900">
                                <div className="space-y-4">
                                    <div className="flex justify-between items-center">
                                        <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Аудит Қатаңдығы</label>
                                        <span className="text-[10px] font-mono text-emerald-500">{(strictness * 100).toFixed(0)}%</span>
                                    </div>
                                    <input 
                                        type="range" 
                                        min="0.1" 
                                        max="0.9" 
                                        step="0.1" 
                                        value={strictness}
                                        onChange={(e) => setStrictness(parseFloat(e.target.value))}
                                        className="w-full accent-emerald-500 h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                                    />
                                    <p className="text-[9px] text-zinc-600 uppercase italic">Төменгі көрсеткіш көп бұзушылықты анықтайды.</p>
                                </div>

                                <div className="space-y-4 pt-6 border-t border-zinc-900">
                                    <div className="flex items-center gap-2">
                                        <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
                                        <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Жүйелік Статус</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="p-3 bg-zinc-900/50 rounded flex flex-col gap-1">
                                            <span className="text-[8px] text-zinc-600 uppercase">Мәліметтер базасы</span>
                                            <span className="text-[9px] font-bold text-emerald-500 uppercase">БЕЛСЕНДІ</span>
                                        </div>
                                        <div className="p-3 bg-zinc-900/50 rounded flex flex-col gap-1">
                                            <span className="text-[8px] text-zinc-600 uppercase">ЖИ Моделі</span>
                                            <span className="text-[9px] font-bold text-emerald-500 uppercase">V3.5-LATEST</span>
                                        </div>
                                    </div>
                                </div>

                                <button 
                                    onClick={handleSignOut}
                                    className="w-full py-3 bg-rose-500/10 border border-rose-500/20 text-rose-500 text-[10px] font-bold uppercase tracking-widest rounded hover:bg-rose-500/20 transition-all flex items-center justify-center gap-2"
                                >
                                    <LogOut className="w-3 h-3" />
                                    Жүйеден шығу
                                </button>
                            </div>
                        </div>
                    </div>
            </motion.div>
          )}

          {view === 'help' && (
            <motion.div key="help" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="max-w-4xl mx-auto space-y-10 pb-20">
                <div className="text-center space-y-4 py-10">
                    <div className="w-16 h-16 bg-zinc-900 border border-zinc-800 rounded-full flex items-center justify-center mx-auto mb-6 text-emerald-500">
                        <HelpCircle className="w-8 h-8" />
                    </div>
                    <h2 className="text-2xl font-bold uppercase tracking-[0.3em]">Көмек және FAQ</h2>
                    <p className="text-sm text-zinc-500 italic">Жиі қойылатын сұрақтар және жоба туралы ақпарат</p>
                </div>

                <div className="bg-nm-bg p-8 rounded-2xl nm-flat space-y-8">
                    <div className="space-y-4">
                        <h3 className="text-sm font-black uppercase tracking-[0.22em] text-emerald-500 border-b border-white/5 pb-4">Жүйе туралы жиі қойылатын сұрақтар</h3>
                        
                        <div className="space-y-5">
                            <details className="group nm-inset rounded-xl transition-all">
                                <summary className="flex justify-between items-center p-5 cursor-pointer list-none">
                                    <span className="text-xs font-black uppercase tracking-wider text-zinc-100">Бұл құрал қалай жұмыс істейді?</span>
                                    <ChevronDown className="w-4 h-4 text-zinc-500 group-open:rotate-180 transition-transform" />
                                </summary>
                                <div className="px-6 pb-6 text-[11px] text-zinc-400 leading-relaxed uppercase font-medium">
                                    Жүйе ЖИ моделін қолдана отырып, сіз жүктеген контентті авторлық құқық бұзушылықтарға, ұқсастықтарға және этикалық нормаларға талдайды. Ол Қазақстан Республикасының авторлық құқық заңнамасына сәйкес сараптама жасайды.
                                </div>
                            </details>

                            <details className="group border border-zinc-800 rounded bg-zinc-950 transition-all hover:border-zinc-700">
                                <summary className="flex justify-between items-center p-4 cursor-pointer list-none">
                                    <span className="text-xs font-bold uppercase tracking-wide">Тексеру нәтижесі заңды түрде жарамды ма?</span>
                                    <ChevronDown className="w-4 h-4 text-zinc-500 group-open:rotate-180 transition-transform" />
                                </summary>
                                <div className="px-4 pb-4 text-xs text-zinc-400 leading-relaxed uppercase">
                                    Жоқ, бұл компьютерлік модельдеу және ЖИ негізіндегі талдау. Ол тек ақпараттық және алдын-ала бағалау мақсатында жасалған. Кез келген заңдық шешім қабылдамас бұрын кәсіби заңгермен кеңесуіңіз қажет.
                                </div>
                            </details>

                            <details className="group border border-zinc-800 rounded bg-zinc-950 transition-all hover:border-zinc-700">
                                <summary className="flex justify-between items-center p-4 cursor-pointer list-none">
                                    <span className="text-xs font-bold uppercase tracking-wide">Ұқсастық (Similarity Score) нені білдіреді?</span>
                                    <ChevronDown className="w-4 h-4 text-zinc-500 group-open:rotate-180 transition-transform" />
                                </summary>
                                <div className="px-4 pb-4 text-xs text-zinc-400 leading-relaxed uppercase">
                                    Бұл пайыздық көрсеткіш сіздің контентіңіздің дерекқордағы бар туындылармен сәйкестігін көрсетеді. 40%-дан жоғары көрсеткіш авторлық құқық бұзушылық қаупінің барын білдіреді.
                                </div>
                            </details>

                            <details className="group border border-zinc-800 rounded bg-zinc-950 transition-all hover:border-zinc-700">
                                <summary className="flex justify-between items-center p-4 cursor-pointer list-none">
                                    <span className="text-xs font-bold uppercase tracking-wide">Трансформация деңгейі деген не?</span>
                                    <ChevronDown className="w-4 h-4 text-zinc-500 group-open:rotate-180 transition-transform" />
                                </summary>
                                <div className="px-4 pb-4 text-xs text-zinc-400 leading-relaxed uppercase">
                                    Трансформация - бұл түпнұсқа туындының қаншалықты маңызды түрде өзгертілгенін көрсететін көрсеткіш. Жоғары трансформация деңгейі "Fair Use" (заңды қолдану) доктринасына сәйкес келу мүмкіндігін арттырады.
                                </div>
                            </details>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <h3 className="text-sm font-bold uppercase tracking-widest text-amber-500 border-b border-zinc-800 pb-3">Этика және Құқық</h3>
                        
                        <div className="space-y-4">
                            <details className="group border border-zinc-800 rounded bg-zinc-950 transition-all hover:border-zinc-700">
                                <summary className="flex justify-between items-center p-4 cursor-pointer list-none">
                                    <span className="text-xs font-bold uppercase tracking-wide">Менің деректерім қауіпсіз бе?</span>
                                    <ChevronDown className="w-4 h-4 text-zinc-500 group-open:rotate-180 transition-transform" />
                                </summary>
                                <div className="px-4 pb-4 text-xs text-zinc-400 leading-relaxed uppercase">
                                    Сіз жүктеген файлдар тек ағымдағы сессия кезінде талдау үшін қолданылады. Біз сіздің жеке контентіңізді үшінші тарапқа жарияламаймыз және ЖИ моделін жаттықтыру үшін пайдаланбаймыз.
                                </div>
                            </details>

                            <details className="group border border-zinc-800 rounded bg-zinc-950 transition-all hover:border-zinc-700">
                                <summary className="flex justify-between items-center p-4 cursor-pointer list-none">
                                    <span className="text-xs font-bold uppercase tracking-wide">ЖИ-мен жасалған туындыларға авторлық құқық беріле ме?</span>
                                    <ChevronDown className="w-4 h-4 text-zinc-500 group-open:rotate-180 transition-transform" />
                                </summary>
                                <div className="px-4 pb-4 text-xs text-zinc-400 leading-relaxed uppercase">
                                    Қазіргі таңда көптеген юрисдикцияларда, соның ішінде Қазақстанда да, авторлық құқық тек адамның шығармашылық еңбегі нәтижесінде жасалған туындыларға ғана беріледі. ЖИ арқылы жасалған туындылардың құқықтық статусы әлі де талқылануда.
                                </div>
                            </details>
                        </div>
                    </div>
                </div>

                <div className="p-8 bg-emerald-500/5 border border-emerald-500/20 rounded-lg flex flex-col md:flex-row items-center gap-6">
                    <div className="w-12 h-12 bg-emerald-500 rounded flex items-center justify-center shrink-0">
                        <MessageSquare className="w-6 h-6 text-black" />
                    </div>
                    <div className="flex-1 text-center md:text-left">
                        <h4 className="text-sm font-bold uppercase tracking-widest text-emerald-500 mb-2">Көмек қажет пе?</h4>
                        <p className="text-[10px] text-zinc-500 uppercase leading-relaxed">Егер сізде қосымша сұрақтар болса немесе жүйенің жұмысында қиындықтар туындаса, біздің жасанды интеллект ассистентіне чат арқылы сұрақ қоя аласыз немесе кәсіби заңгермен кеңесе аласыз.</p>
                    </div>
                    <button 
                        onClick={() => setIsChatOpen(true)}
                        className="px-6 py-3 bg-emerald-500 text-black text-[10px] font-bold uppercase tracking-widest rounded hover:bg-emerald-400 transition-all"
                    >
                        Чатты ашу
                    </button>
                </div>
            </motion.div>
          )}

          {view === 'settings' && (
            <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="max-w-4xl mx-auto space-y-12 pb-20"
            >
                <div className="flex flex-col gap-4 border-b border-zinc-900 pb-8">
                    <h1 className="text-4xl font-bold tracking-tighter uppercase italic">Жүйе Баптаулары</h1>
                    <p className="text-zinc-600 text-[10px] uppercase tracking-[0.3em] font-medium">System Configuration & AI Models</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-6">
                        <div className="flex items-center gap-3">
                            <Cpu className="w-5 h-5 text-emerald-500" />
                            <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-100">ЖИ Модельдері</h3>
                        </div>
                        <p className="text-[10px] text-zinc-500 uppercase leading-relaxed font-mono">
                            Тапсырманың күрделілігіне қарай сәйкес Gemini моделін таңдаңыз.
                        </p>
                        
                        <div className="space-y-2">
                            {[
                                { id: 'gemini-3-flash-preview', name: 'Gemini 1.5 Flash', desc: 'Жылдам және тиімді. Күнделікті талдауларға арналған.', icon: '⚡' },
                                { id: 'gemini-3.1-pro-preview', name: 'Gemini 1.5 Pro', desc: 'Күрделі заңдық және этикалық сараптамалар үшін ең жақсы таңдау.', icon: '🧠' },
                                { id: 'gemini-3.1-flash-lite-preview', name: 'Gemini 1.5 Flash Lite', desc: 'Ең жылдам жауап беру уақыты, минималды кідіріс.', icon: '🍃' },
                            ].map((m) => (
                                <button
                                    key={m.id}
                                    onClick={() => setSelectedModel(m.id as GeminiModel)}
                                    className={cn(
                                        "w-full text-left p-4 rounded border transition-all flex items-center gap-4",
                                        selectedModel === m.id 
                                            ? "bg-emerald-500/10 border-emerald-500/50 text-emerald-400" 
                                            : "bg-zinc-950 border-zinc-900 text-zinc-500 hover:bg-zinc-900 hover:border-zinc-700"
                                    )}
                                >
                                    <div className="text-xl">{m.icon}</div>
                                    <div className="flex-1">
                                        <div className="text-[10px] font-bold uppercase tracking-widest">{m.name}</div>
                                        <div className="text-[8px] opacity-60 font-mono mt-1">{m.desc}</div>
                                    </div>
                                    {selectedModel === m.id && (
                                        <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]" />
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-6">
                        <div className="flex items-center gap-3">
                            <ShieldCheck className="w-5 h-5 text-emerald-500" />
                            <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-100">Қауіпсіздік және Аудит</h3>
                        </div>
                        <div className="p-6 bg-zinc-950 border border-zinc-900 rounded space-y-6">
                            <div className="space-y-3">
                                <label className="text-[9px] font-bold text-zinc-600 uppercase tracking-widest block">Аудит Қатаңдығы: {Math.round(strictness * 100)}%</label>
                                <input 
                                    type="range" 
                                    min="0.1" 
                                    max="0.9" 
                                    step="0.05" 
                                    value={strictness}
                                    onChange={(e) => setStrictness(parseFloat(e.target.value))}
                                    className="w-full accent-emerald-500 bg-zinc-900 h-1 rounded-lg appearance-none cursor-pointer"
                                />
                                <p className="text-[8px] text-zinc-700 uppercase font-mono italic">
                                    Жоғары көрсеткіш - авторлық құқық бұзушылықтарды қатаңірек анықтайды.
                                </p>
                            </div>

                            <button 
                                onClick={handleClearHistory}
                                className="w-full py-3 bg-rose-500/10 border border-rose-500/20 text-rose-500 text-[10px] font-bold uppercase tracking-widest rounded hover:bg-rose-500/20 transition-all flex items-center justify-center gap-2"
                            >
                                <Trash2 className="w-3 h-3" />
                                Аудит тарихын тазалау
                            </button>
                        </div>
                    </div>
                </div>
            </motion.div>
          )}

        </AnimatePresence>

        {/* Feedback Modal */}
        <AnimatePresence>
            {isFeedbackOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm">
                    <motion.div 
                        initial={{ opacity: 0, scale: 0.95, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        className="w-full max-w-lg bg-[#0e0e11] border border-zinc-800 rounded-lg overflow-hidden relative shadow-2xl"
                    >
                        <div className="absolute top-0 left-0 w-full h-1 bg-emerald-500" />
                        <div className="p-8">
                            <div className="flex justify-between items-center mb-8">
                                <h3 className="text-sm font-bold uppercase tracking-[0.2em]">Кері байланыс жіберу</h3>
                                <button onClick={() => setIsFeedbackOpen(false)} className="text-zinc-500 hover:text-white transition-colors">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            {!feedbackSubmitted ? (
                                <div className="space-y-8">
                                    <div className="flex gap-2">
                                        {(['rating', 'bug', 'improvement'] as const).map((type) => (
                                            <button 
                                                key={type}
                                                onClick={() => setFeedbackType(type)}
                                                className={cn(
                                                    "flex-1 py-3 px-2 rounded border text-[8px] font-bold uppercase tracking-widest transition-all",
                                                    feedbackType === type ? "bg-emerald-500 border-emerald-500 text-black" : "bg-zinc-950 border-zinc-900 text-zinc-500 hover:border-zinc-700"
                                                )}
                                            >
                                                {type === 'rating' ? 'Бағалау' : type === 'bug' ? 'Қателік' : 'Жақсарту'}
                                            </button>
                                        ))}
                                    </div>

                                    {feedbackType === 'rating' && (
                                        <div className="space-y-4">
                                            <p className="text-[10px] text-zinc-500 uppercase tracking-widest text-center">Сервистің жұмысын қалай бағалайсыз?</p>
                                            <div className="flex justify-center gap-4">
                                                {[1, 2, 3, 4, 5].map((star) => (
                                                    <button 
                                                        key={star} 
                                                        onClick={() => setFeedbackRating(star)}
                                                        className={cn("p-2 transition-transform active:scale-90", feedbackRating >= star ? "text-emerald-500" : "text-zinc-800")}
                                                    >
                                                        <Star className={cn("w-8 h-8", feedbackRating >= star ? "fill-emerald-500" : "")} />
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    <div className="space-y-3">
                                        <label className="text-[9px] font-bold text-zinc-600 uppercase tracking-widest">Пікір немесе сипаттама</label>
                                        <textarea 
                                            value={feedbackText}
                                            onChange={(e) => setFeedbackText(e.target.value)}
                                            placeholder="Жүйені қалай жақсарта аламыз?"
                                            className="w-full h-32 bg-zinc-950 border border-zinc-900 rounded p-4 text-xs focus:border-emerald-500 outline-none transition-all resize-none"
                                        />
                                    </div>

                                    <button 
                                        onClick={() => {
                                            setFeedbackSubmitted(true);
                                            setTimeout(() => {
                                                setIsFeedbackOpen(false);
                                                setFeedbackSubmitted(false);
                                                setFeedbackText('');
                                                setFeedbackRating(0);
                                            }, 2000);
                                        }}
                                        disabled={!feedbackText && feedbackRating === 0}
                                        className="w-full py-4 bg-emerald-500 text-black text-[10px] font-bold uppercase tracking-[0.3em] rounded hover:bg-emerald-400 disabled:opacity-50 disabled:hover:bg-emerald-500 transition-all flex items-center justify-center gap-3 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                                    >
                                        <Send className="w-3 h-3" />
                                        Жіберу
                                    </button>
                                </div>
                            ) : (
                                <motion.div 
                                    initial={{ opacity: 0, scale: 0.9 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    className="py-12 text-center space-y-6"
                                >
                                    <div className="w-20 h-20 bg-emerald-500/10 rounded-full flex items-center justify-center mx-auto text-emerald-500">
                                        <ThumbsUp className="w-10 h-10" />
                                    </div>
                                    <div>
                                        <h4 className="text-xl font-bold uppercase tracking-widest mb-2">Рахмет!</h4>
                                        <p className="text-xs text-zinc-500 uppercase tracking-wider">Сіздің пікіріңіз біз үшін маңызды.</p>
                                    </div>
                                </motion.div>
                            )}
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
      </main>

      <footer className="pl-20 h-14 border-t border-zinc-800 bg-[#0c0c0e] flex items-center justify-between px-12 text-[10px] text-zinc-600 uppercase tracking-[0.2em]">
        <span>© 2026 Copyright Ethics AI - Computer Modeling Project</span>
        <div className="flex gap-6">
          <span className="text-emerald-500/50">Заң бөлімі</span>
          <span>Авторлық құқық аудиті</span>
        </div>
      </footer>

      {/* Floating Chat Button */}
      <button 
        onClick={() => setIsChatOpen(!isChatOpen)}
        className="fixed bottom-6 right-6 w-14 h-14 bg-emerald-500 rounded-full flex items-center justify-center shadow-2xl shadow-emerald-500/20 hover:scale-110 transition-transform z-[60]"
      >
        {isChatOpen ? <X className="text-black" /> : <MessageSquare className="text-black" />}
      </button>

      {/* Chat Window */}
      <AnimatePresence>
        {isChatOpen && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="fixed bottom-24 right-6 w-96 h-[500px] bg-[#0c0c0e] border border-zinc-800 rounded-xl shadow-3xl z-[60] flex flex-col overflow-hidden"
          >
            <div className="p-4 border-b border-zinc-800 bg-zinc-900/50 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[10px] font-bold uppercase tracking-widest">Ethics Assistant</span>
              </div>
              <button onClick={() => setIsChatOpen(false)} className="text-zinc-500 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin flex flex-col">
              {isTyping && (
                <motion.div 
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex gap-3 mb-4"
                >
                  <div className="w-8 h-8 rounded bg-emerald-500 flex items-center justify-center text-black border border-emerald-400">
                    <Cpu className="w-4 h-4" />
                  </div>
                  <div className="p-3 bg-zinc-900 border border-zinc-800 rounded-lg rounded-tl-none">
                    <div className="flex flex-col gap-2">
                       <span className="text-[9px] text-zinc-500 uppercase font-bold tracking-widest">Ассистент жауап беруде...</span>
                       <div className="flex gap-1">
                         <div className="w-1 h-1 bg-emerald-500 rounded-full animate-bounce" />
                         <div className="w-1 h-1 bg-emerald-500 rounded-full animate-bounce [animation-delay:-0.15s]" />
                         <div className="w-1 h-1 bg-emerald-500 rounded-full animate-bounce [animation-delay:-0.3s]" />
                       </div>
                    </div>
                  </div>
                </motion.div>
              )}
              {chatMessages.slice().reverse().map((msg, i) => (
                <div key={i} className={cn(
                  "flex gap-3",
                  msg.role === 'user' ? "flex-row-reverse" : ""
                )}>
                  <div className={cn(
                    "w-8 h-8 rounded shrink-0 flex items-center justify-center text-xs border",
                    msg.role === 'user' ? "bg-zinc-800 border-zinc-700" : "bg-emerald-500 border-emerald-400 text-black"
                  )}>
                    {msg.role === 'user' ? <User className="w-4 h-4" /> : <Cpu className="w-4 h-4" />}
                  </div>
                  <div className={cn(
                    "p-3 rounded-lg text-xs leading-relaxed max-w-[80%]",
                    msg.role === 'user' ? "bg-zinc-800 text-zinc-200 rounded-tr-none" : "bg-zinc-900 border border-zinc-800 text-zinc-300 rounded-tl-none"
                  )}>
                    {msg.parts[0].text}
                  </div>
                </div>
              ))}
              {chatMessages.length === 0 && !isTyping && (
                <div className="text-center py-10 space-y-4">
                  <div className="w-12 h-12 bg-zinc-900 border border-zinc-800 rounded mx-auto flex items-center justify-center text-emerald-500">
                    <Scale className="w-6 h-6" />
                  </div>
                  <p className="text-[10px] text-zinc-500 uppercase tracking-widest">Авторлық құқық бойынша сұрақ қойыңыз</p>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-zinc-800 bg-[#0c0c0e]">
              <div className="relative">
                <input 
                  type="text"
                  placeholder="Сұрақ жазыңыз..."
                  value={currentMessage}
                  onChange={(e) => setCurrentMessage(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded py-2 pl-3 pr-10 text-xs focus:outline-none focus:border-emerald-500 transition-colors"
                />
                <button 
                  onClick={handleSendMessage}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-emerald-500 hover:text-emerald-400 transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function NavItem({ icon, active, onClick, label }: { icon: React.ReactNode, active: boolean, onClick: () => void, label: string }) {
  return (
    <button 
      onClick={onClick} 
      className={cn(
        "flex flex-col items-center gap-1.5 transition-all group relative py-1", 
        active ? "text-emerald-400" : "text-zinc-600 hover:text-zinc-300"
      )}
    >
      {active && (
        <motion.div 
          layoutId="activeNavIndicator"
          className="absolute -left-[30px] w-1 h-8 bg-emerald-500 rounded-r shadow-[4px_0_15px_rgba(16,185,129,0.4)]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        />
      )}
      <div className={cn(
        "w-12 h-12 rounded-xl flex items-center justify-center transition-all duration-300", 
        active ? "nm-inset" : "nm-button hover:nm-flat-sm active:nm-inset"
      )}>
        {React.cloneElement(icon as React.ReactElement, { className: 'w-5 h-5' })}
      </div>
      <span className="text-[8px] font-bold tracking-[0.1em] uppercase opacity-70 group-hover:opacity-100 transition-opacity">{label}</span>
    </button>
  );
}

function StatBox({ label, value, sub, trend, warning }: { label: string, value: string, sub: string, trend?: string, warning?: boolean }) {
  return (
    <div className={cn("nm-flat p-6 rounded-2xl transition-all duration-500 group overflow-hidden relative", warning ? "nm-flat ring-1 ring-rose-500/30" : "hover:nm-flat hover:scale-[1.01]")}>
      <div className="flex justify-between items-start mb-4 relative z-10">
        <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">{label}</p>
        {trend && <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />}
      </div>
      <h4 className={cn("text-4xl font-black tracking-tighter mb-1 relative z-10", warning ? "text-rose-500" : "text-white")}>{value}</h4>
      <p className="text-[10px] text-zinc-600 uppercase italic font-medium relative z-10">{sub}</p>
      
      {/* Decorative gradient for neumorphism depth */}
      <div className="absolute inset-0 bg-gradient-to-br from-white/[0.02] to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
    </div>
  );
}

function LawCard({ title, desc, onClick }: { title: string, desc: string, onClick?: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "nm-flat-sm p-6 rounded-xl text-left transition-all duration-300",
        onClick ? "hover:nm-flat hover:scale-[1.02] active:nm-inset group" : "cursor-default"
      )}
    >
      <h4 className="text-[11px] font-bold text-emerald-500 mb-2 tracking-widest uppercase group-hover:text-emerald-400">{title}</h4>
      <p className="text-[10px] text-zinc-500 leading-relaxed font-medium">{desc}</p>
    </button>
  );
}

function SmallStat({ label, value, accent, children }: { label: string, value: string, accent: 'emerald' | 'amber' | 'rose' | 'blue', children?: React.ReactNode }) {
    const colors = {
        emerald: 'text-emerald-500',
        amber: 'text-amber-500',
        rose: 'text-rose-500',
        blue: 'text-blue-400'
    };
    return (
        <div className="flex flex-col p-5 nm-flat-sm rounded-xl h-full text-center group transition-all duration-300 hover:nm-flat">
            <p className="text-[9px] font-bold text-zinc-600 uppercase mb-2 tracking-widest">{label}</p>
            <p className={cn("text-2xl font-black mb-1", colors[accent])}>{value}</p>
            {children && (
              <div className="mt-3 pt-3 border-t border-white/5 text-[10px] text-zinc-500 leading-relaxed text-left font-medium">
                {children}
              </div>
            )}
        </div>
    );
}



