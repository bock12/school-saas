'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import {
  Bell,
  BellOff,
  Download,
  FileText,
  ArrowRight,
  ArrowLeft,
  ArrowDown,
  Check,
  Calendar,
  Clock,
  Pin,
  PinOff,
  Search,
  Send,
  Paperclip,
  Smile,
  Mic,
  Square,
  Play,
  Pause,
  Phone,
  Video,
  MoreVertical,
  Users,
  GraduationCap,
  X,
  CheckCheck,
  MessageSquarePlus,
  Settings,
  Reply,
  Copy,
  Pencil,
  Trash2,
  RefreshCw,
  Info,
  RotateCcw,
  ChevronUp,
  ChevronDown,
  Image as ImageIcon,
  CheckCircle2,
} from 'lucide-react';
import {
  acknowledgeStudentAnnouncementAction,
  deleteStudentChatMessageAction,
  editStudentChatMessageAction,
  getStudentChatMessagesAction,
  markStudentChatReadAction,
  sendStudentChatMessageAction,
  startStudentDirectChatAction,
  toggleStudentChatReactionAction,
  toggleStudentChatThreadFlagAction,
} from '@/lib/actions/student-portal';
import type {
  StudentAnnouncementItem,
  StudentChatContact,
  StudentChatMessage,
  StudentChatThread,
  StudentPortalBundle,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface MessagesAnnouncementsTabProps {
  bundle: StudentPortalBundle;
  onDownloadDocument: (title: string, body: string) => void;
}

type CommTab = 'announcements' | 'messages' | 'groups' | 'staff';
type AnnouncementCategory = 'All' | 'Urgent' | 'Academics' | 'Events' | 'Sports' | 'General';
type ChatFilter = 'All' | 'Unread' | 'Teachers' | 'Groups';

const OFFICIAL_CIRCULARS = [
  { name: 'Term_1_Closing_Circular_2026.pdf', size: '420 KB' },
  { name: 'Academic_Calendar_2026_2027.pdf', size: '1.1 MB' },
  { name: 'School_Uniform_Dress_Code_Guide.pdf', size: '650 KB' },
  { name: 'Second_Term_Fee_Structure.pdf', size: '340 KB' },
  { name: 'Interhouse_Sports_Schedule.pdf', size: '280 KB' },
];

const EMOJI_GROUPS = [
  '😀', '😊', '🙂', '😄', '😅', '🤔',
  '👍', '👏', '🙏', '🤝', '❤️', '⭐',
  '✅', '🔥', '🎉', '💡', '📚', '📝',
  '📌', '⏰', '🧪', '📐', '🎯', '💪',
  '😮', '😢', '🙌', '💯', '👌', '✨',
];

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '✅'];

const PLAYBACK_SPEEDS = [1, 1.5, 2] as const;

const WAVEFORM_BARS = [10, 18, 24, 14, 20, 26, 16, 22, 12, 18, 24, 15, 19, 11, 8];

const CALL_SLOTS = [
  'Today, 03:30 PM',
  'Today, 04:15 PM',
  'Tomorrow, 09:30 AM',
  'Tomorrow, 02:00 PM',
  'Next Lab / Free Period',
];

const PREFS_STORAGE_KEY = 'student_portal_comm_prefs_v1';

interface PendingAttachment {
  name: string;
  size: string;
  sizeBytes: number;
  fileType: 'pdf' | 'doc' | 'image' | 'audio' | 'file';
  url?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function parseDurationSec(label?: string): number {
  if (!label) return 15;
  const parts = label.split(':').map((p) => Number(p));
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return Math.max(3, parts[0] * 60 + parts[1]);
  }
  return 15;
}

function getFileType(file: File): PendingAttachment['fileType'] {
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
    return 'image';
  }
  if (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|webm|m4a)$/i.test(file.name)) {
    return 'audio';
  }
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    return 'pdf';
  }
  if (/\.(docx?|txt|rtf)$/i.test(file.name)) {
    return 'doc';
  }
  return 'file';
}

function getInitials(name: string): string {
  const parts = name
    .replace(/^(dr\.?|mr\.?|mrs\.?|ms\.?|prof\.?)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
}

function renderHighlightedText(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark
        key={`${idx}-${part}`}
        className="bg-[#F5B700]/60 text-slate-950 rounded px-0.5"
      >
        {part}
      </mark>
    ) : (
      <span key={`${idx}-${part}`}>{part}</span>
    ),
  );
}

function getNowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

export function MessagesAnnouncementsTab({
  bundle,
  onDownloadDocument,
}: MessagesAnnouncementsTabProps) {
  const [commTab, setCommTab] = useState<CommTab>('announcements');
  const [announcements, setAnnouncements] = useState<StudentAnnouncementItem[]>(
    bundle.announcements,
  );
  const [categoryFilter, setCategoryFilter] = useState<AnnouncementCategory>('All');
  const [annSearch, setAnnSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [selectedNotice, setSelectedNotice] = useState<StudentAnnouncementItem | null>(null);
  const [showNotifPrefs, setShowNotifPrefs] = useState(false);
  const [prefEmail, setPrefEmail] = useState(true);
  const [prefSms, setPrefSms] = useState(true);
  const [prefUrgentOnly, setPrefUrgentOnly] = useState(false);
  const [showAllCirculars, setShowAllCirculars] = useState(false);

  // Direct Chat state
  const [threads, setThreads] = useState<StudentChatThread[]>(bundle.chatThreads);
  const [activeThreadId, setActiveThreadId] = useState<string>(
    bundle.chatThreads[0]?.id || '',
  );
  // Responsive mobile/tablet pane toggle: false = show thread list, true = show chat canvas
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [chatFilter, setChatFilter] = useState<ChatFilter>('All');
  const [draftText, setDraftText] = useState('');
  const [replyingTo, setReplyingTo] = useState<StudentChatMessage | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [activeMessageMenuId, setActiveMessageMenuId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  // In-conversation search
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [inChatMatchIdx, setInChatMatchIdx] = useState(0);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordCancelRef = useRef(false);
  const recordingSecRef = useRef(0);

  // Voice playback state
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [audioProgressMap, setAudioProgressMap] = useState<Record<string, number>>({});
  const [playbackSpeedIdx, setPlaybackSpeedIdx] = useState(0);
  const audioElemRef = useRef<HTMLAudioElement | null>(null);
  const simAudioTimerRef = useRef<number | null>(null);

  // Modals & menus
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [newChatSearch, setNewChatSearch] = useState('');
  const [showChatSettingsModal, setShowChatSettingsModal] = useState(false);
  const [showThreadMenu, setShowThreadMenu] = useState(false);
  const [showThreadInfoModal, setShowThreadInfoModal] = useState(false);
  const [callModalMode, setCallModalMode] = useState<'audio' | 'video' | null>(null);
  const [callTopic, setCallTopic] = useState('');
  const [callSlot, setCallSlot] = useState(CALL_SLOTS[0]);
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(true);
  const [enterToSend, setEnterToSend] = useState(true);
  const [chatToast, setChatToast] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Refs
  const messageStreamRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const emojiPopoverRef = useRef<HTMLDivElement | null>(null);
  const threadMenuRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const msgCounterRef = useRef(1);

  const playbackSpeed = PLAYBACK_SPEEDS[playbackSpeedIdx];

  const triggerToast = useCallback((msg: string) => {
    setChatToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setChatToast(null), 2800);
  }, []);

  // Load saved notification & chat UI preferences from localStorage (hydration-safe)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<{
          prefEmail: boolean;
          prefSms: boolean;
          prefUrgentOnly: boolean;
          readReceiptsEnabled: boolean;
          enterToSend: boolean;
        }>;
        if (typeof parsed.prefEmail === 'boolean') setPrefEmail(parsed.prefEmail);
        if (typeof parsed.prefSms === 'boolean') setPrefSms(parsed.prefSms);
        if (typeof parsed.prefUrgentOnly === 'boolean') setPrefUrgentOnly(parsed.prefUrgentOnly);
        if (typeof parsed.readReceiptsEnabled === 'boolean') {
          setReadReceiptsEnabled(parsed.readReceiptsEnabled);
        }
        if (typeof parsed.enterToSend === 'boolean') setEnterToSend(parsed.enterToSend);
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const savePrefs = useCallback(
    (patch: Partial<{
      prefEmail: boolean;
      prefSms: boolean;
      prefUrgentOnly: boolean;
      readReceiptsEnabled: boolean;
      enterToSend: boolean;
    }>) => {
      try {
        const next = {
          prefEmail,
          prefSms,
          prefUrgentOnly,
          readReceiptsEnabled,
          enterToSend,
          ...patch,
        };
        window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    },
    [prefEmail, prefSms, prefUrgentOnly, readReceiptsEnabled, enterToSend],
  );

  // Close popovers on outside click / Escape
  useEffect(() => {
    function handlePointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (emojiPopoverRef.current && !emojiPopoverRef.current.contains(target)) {
        setShowEmojiPicker(false);
      }
      if (threadMenuRef.current && !threadMenuRef.current.contains(target)) {
        setShowThreadMenu(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setShowEmojiPicker(false);
        setShowThreadMenu(false);
        setActiveMessageMenuId(null);
        setConfirmDeleteId(null);
        if (editingMsgId) setEditingMsgId(null);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [editingMsgId]);

  // Cleanup timers & audio stream on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (simAudioTimerRef.current) window.clearInterval(simAudioTimerRef.current);
      if (audioElemRef.current) {
        audioElemRef.current.pause();
        audioElemRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        recordCancelRef.current = true;
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const totalUnreadChat = threads.reduce((acc, t) => acc + t.unreadCount, 0);
  const studyGroups = threads.filter((t) => t.kind === 'group');

  const sortedAndFilteredThreads = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    const list = threads.filter((t) => {
      if (chatFilter === 'Unread' && t.unreadCount === 0) return false;
      if (chatFilter === 'Teachers' && t.kind !== 'teacher') return false;
      if (chatFilter === 'Groups' && t.kind !== 'group') return false;
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.lastPreview.toLowerCase().includes(q) &&
        !t.subtitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)));
  }, [threads, chatFilter, chatSearch]);

  const activeThread =
    threads.find((t) => t.id === activeThreadId) || threads[0] || null;

  const filteredAnnouncements = useMemo(() => {
    const q = annSearch.trim().toLowerCase();
    const list = announcements.filter((a) => {
      if (categoryFilter !== 'All' && a.category !== categoryFilter) return false;
      if (
        q &&
        !a.title.toLowerCase().includes(q) &&
        !a.summary.toLowerCase().includes(q) &&
        !a.author.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    return sortOrder === 'oldest' ? [...list].reverse() : list;
  }, [announcements, categoryFilter, annSearch, sortOrder]);

  // Directory contacts for starting a new DM
  const availableContacts = useMemo<StudentChatContact[]>(() => {
    if (bundle.chatContacts && bundle.chatContacts.length > 0) {
      return bundle.chatContacts;
    }
    const seen = new Set<string>();
    const fromCourses: StudentChatContact[] = [];
    for (const c of bundle.courses) {
      if (!c.teacherName || seen.has(c.teacherName)) continue;
      seen.add(c.teacherName);
      fromCourses.push({
        profileId: `course-teacher-${c.id}`,
        fullName: c.teacherName,
        role: 'teacher',
        subtitle: `${c.subjectName} Faculty`,
        initials: c.teacherInitials || getInitials(c.teacherName),
        online: true,
      });
    }
    return fromCourses;
  }, [bundle.chatContacts, bundle.courses]);

  const filteredModalContacts = useMemo(() => {
    const q = newChatSearch.trim().toLowerCase();
    return availableContacts.filter(
      (c) =>
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q),
    );
  }, [availableContacts, newChatSearch]);

  const filteredModalThreads = useMemo(() => {
    const q = newChatSearch.trim().toLowerCase();
    return threads.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q),
    );
  }, [threads, newChatSearch]);

  // In-conversation search matches
  const inChatMatches = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q || !activeThread) return [];
    return activeThread.messages
      .filter(
        (m) =>
          !m.isDeleted &&
          (m.text.toLowerCase().includes(q) ||
            (m.attachment?.name.toLowerCase().includes(q) ?? false)),
      )
      .map((m) => m.id);
  }, [activeThread, inChatQuery]);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = messageStreamRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
    setShowScrollBottom(false);
  }, []);

  const scrollToMessage = useCallback((msgId: string) => {
    const el = document.getElementById(`chat-msg-${msgId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(msgId);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === msgId ? null : prev));
    }, 1800);
  }, []);

  // Scroll to bottom when switching active thread or entering chat tab
  const activeMessageCount = activeThread?.messages.length ?? 0;
  useEffect(() => {
    if (commTab !== 'messages' || !activeThreadId) return;
    const id = window.requestAnimationFrame(() => scrollToBottom(false));
    return () => window.cancelAnimationFrame(id);
  }, [commTab, activeThreadId, mobileShowChat, scrollToBottom]);

  // Gently scroll to bottom on newly added messages if user is near bottom
  useEffect(() => {
    if (commTab !== 'messages') return;
    const el = messageStreamRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 180) {
      scrollToBottom(true);
    }
  }, [activeMessageCount, commTab, scrollToBottom]);

  // Track scroll position to display "Jump to latest" button
  function handleMessageStreamScroll() {
    const el = messageStreamRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distance > 200);
  }

  const refreshActiveThread = useCallback(
    async (silent = false) => {
      if (!activeThread || !isUuid(activeThread.id)) {
        if (!silent) triggerToast('Messages are up to date.');
        return;
      }
      if (!silent) setIsRefreshing(true);
      try {
        const res = await getStudentChatMessagesAction(bundle.school.slug, activeThread.id);
        if (res.success && res.messages.length > 0) {
          setThreads((prev) =>
            prev.map((t) => {
              if (t.id !== activeThread.id) return t;
              const last = res.messages[res.messages.length - 1];
              return {
                ...t,
                messages: res.messages,
                lastPreview: last
                  ? last.isDeleted
                    ? 'Message deleted'
                    : last.attachment
                    ? `Attachment: ${last.attachment.name}`
                    : last.audioDuration
                    ? `Voice note (${last.audioDuration})`
                    : last.text
                  : t.lastPreview,
                lastTime: last?.time || t.lastTime,
              };
            }),
          );
          if (!silent) triggerToast('Conversation refreshed.');
        } else if (!silent) {
          triggerToast('Messages are up to date.');
        }
      } catch {
        if (!silent) triggerToast('Could not refresh messages right now.');
      } finally {
        if (!silent) setIsRefreshing(false);
      }
    },
    [activeThread, bundle.school.slug, triggerToast],
  );

  // Live polling for DB-backed active thread (every 12s while tab is visible)
  useEffect(() => {
    if (commTab !== 'messages' || !activeThread || !isUuid(activeThread.id)) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshActiveThread(true);
      }
    }, 12000);
    return () => window.clearInterval(interval);
  }, [commTab, activeThread, refreshActiveThread]);

  function nextLocalId(prefix: string): string {
    msgCounterRef.current += 1;
    return `${prefix}-local-${msgCounterRef.current}`;
  }

  function handleAcknowledge(id: string) {
    setAnnouncements((prev) =>
      prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a)),
    );
    startTransition(async () => {
      await acknowledgeStudentAnnouncementAction(bundle.school.slug, id);
      triggerToast('Circular receipt acknowledged.');
    });
  }

  function handleSelectThread(threadId: string) {
    setActiveThreadId(threadId);
    setMobileShowChat(true);
    setReplyingTo(null);
    setEditingMsgId(null);
    setActiveMessageMenuId(null);
    setConfirmDeleteId(null);
    setShowThreadMenu(false);
    setShowInChatSearch(false);
    setInChatQuery('');
    setInChatMatchIdx(0);
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t)),
    );
    if (isUuid(threadId)) {
      startTransition(async () => {
        await markStudentChatReadAction(bundle.school.slug, threadId);
      });
    }
  }

  async function handleStartChatWithContact(contact: StudentChatContact) {
    const existingByProfile = threads.find(
      (t) => t.otherProfileId && t.otherProfileId === contact.profileId,
    );
    const lastWord = contact.fullName.split(' ').pop()?.toLowerCase() || '';
    const existingByName =
      existingByProfile ||
      threads.find(
        (t) =>
          t.kind !== 'group' &&
          (t.name.toLowerCase().includes(contact.fullName.toLowerCase()) ||
            (lastWord.length > 2 && t.name.toLowerCase().includes(lastWord))),
      );

    if (existingByName) {
      handleSelectThread(existingByName.id);
      setCommTab('messages');
      setShowNewChatModal(false);
      return;
    }

    if (isUuid(contact.profileId)) {
      const res = await startStudentDirectChatAction(bundle.school.slug, contact.profileId);
      if (res.success && res.channelId) {
        const newThread: StudentChatThread = {
          id: res.channelId,
          name: contact.fullName,
          subtitle: contact.subtitle,
          kind: contact.role === 'student' ? 'classmate' : 'teacher',
          online: contact.online,
          statusText: contact.online ? 'Online now' : 'Available via message',
          unreadCount: 0,
          lastPreview: 'Conversation started',
          lastTime: 'Just now',
          initials: contact.initials,
          isSynced: true,
          otherProfileId: contact.profileId,
          messages: [],
        };
        setThreads((prev) => [newThread, ...prev]);
        setActiveThreadId(res.channelId);
        setMobileShowChat(true);
        setCommTab('messages');
        setShowNewChatModal(false);
        return;
      }
    }

    // Create a smooth local thread when contact comes from course list / fallback mode
    const localId = nextLocalId('thr-local');
    const localThread: StudentChatThread = {
      id: localId,
      name: contact.fullName,
      subtitle: contact.subtitle,
      kind: 'teacher',
      online: contact.online,
      statusText: `${contact.subtitle} • Ready to chat`,
      unreadCount: 0,
      lastPreview: 'New conversation',
      lastTime: 'Just now',
      initials: contact.initials,
      messages: [],
    };
    setThreads((prev) => [localThread, ...prev]);
    setActiveThreadId(localId);
    setMobileShowChat(true);
    setCommTab('messages');
    setShowNewChatModal(false);
  }

  function deliverMessage({
    text,
    attachment,
    audioDuration,
  }: {
    text: string;
    attachment?: PendingAttachment | null;
    audioDuration?: string;
  }) {
    if (!activeThread) return;
    const cleanText = text.trim();
    if (!cleanText && !attachment && !audioDuration) return;

    const nowLabel = getNowTimeLabel();
    const tempId = nextLocalId('m');
    const replySnapshot = replyingTo
      ? {
          id: replyingTo.id,
          senderName: replyingTo.senderName,
          content:
            replyingTo.text ||
            (replyingTo.attachment
              ? `Attachment: ${replyingTo.attachment.name}`
              : replyingTo.audioDuration
              ? `Voice note (${replyingTo.audioDuration})`
              : ''),
        }
      : undefined;

    const newMsg: StudentChatMessage = {
      id: tempId,
      senderId: bundle.student.profileId,
      senderName: bundle.student.fullName,
      isMe: true,
      text: cleanText,
      time: nowLabel,
      dateLabel: 'Today',
      isRead: true,
      replyTo: replySnapshot,
      attachment:
        attachment && attachment.fileType !== 'audio'
          ? {
              name: attachment.name,
              size: attachment.size,
              fileType: attachment.fileType,
              url: attachment.url,
            }
          : undefined,
      audioDuration: audioDuration || undefined,
      audioUrl: audioDuration && attachment?.url ? attachment.url : undefined,
    };

    const preview =
      cleanText ||
      (audioDuration
        ? `Voice note (${audioDuration})`
        : attachment
        ? `Attachment: ${attachment.name}`
        : 'Message');

    const targetThreadId = activeThread.id;
    setThreads((prev) =>
      prev.map((t) =>
        t.id === targetThreadId
          ? {
              ...t,
              lastPreview: preview,
              lastTime: nowLabel,
              messages: [...t.messages, newMsg],
            }
          : t,
      ),
    );

    setDraftText('');
    setReplyingTo(null);
    setPendingAttachment(null);
    setShowEmojiPicker(false);
    if (composerInputRef.current) {
      composerInputRef.current.style.height = '40px';
    }
    window.requestAnimationFrame(() => scrollToBottom(true));

    startTransition(async () => {
      const res = await sendStudentChatMessageAction(bundle.school.slug, targetThreadId, {
        text: cleanText,
        replyTo: replySnapshot,
        attachment: audioDuration
          ? {
              type: 'audio',
              name: attachment?.name || 'Voice_note.webm',
              size: attachment?.size || 'Voice Note',
              duration: audioDuration,
              url: attachment?.url,
            }
          : attachment
          ? {
              type: attachment.fileType,
              name: attachment.name,
              size: attachment.size,
              url: attachment.url,
            }
          : undefined,
      });

      if (res.messageId) {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? {
                  ...t,
                  messages: t.messages.map((m) =>
                    m.id === tempId
                      ? { ...m, id: res.messageId!, createdAt: res.createdAt }
                      : m,
                  ),
                }
              : t,
          ),
        );
      }
    });
  }

  function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    deliverMessage({ text: draftText, attachment: pendingAttachment });
  }

  function handleFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      triggerToast('File is too large. Maximum attachment size is 10 MB.');
      return;
    }
    const fileType = getFileType(file);
    const sizeLabel = formatBytes(file.size);

    // Create safe data URL for small images (persists in DB), blob URL for larger/other files
    if (fileType === 'image' && file.size <= 180_000) {
      const reader = new FileReader();
      reader.onload = () => {
        setPendingAttachment({
          name: file.name,
          size: sizeLabel,
          sizeBytes: file.size,
          fileType,
          url: typeof reader.result === 'string' ? reader.result : undefined,
        });
      };
      reader.readAsDataURL(file);
    } else {
      const objectUrl = URL.createObjectURL(file);
      setPendingAttachment({
        name: file.name,
        size: sizeLabel,
        sizeBytes: file.size,
        fileType,
        url: objectUrl,
      });
    }
  }

  function handleDownloadAttachment(msg: StudentChatMessage) {
    const att = msg.attachment;
    if (!att) return;
    if (att.url && (att.url.startsWith('blob:') || att.url.startsWith('data:') || att.url.startsWith('https://') || att.url.startsWith('http://'))) {
      const anchor = document.createElement('a');
      anchor.href = att.url;
      anchor.download = att.name;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      triggerToast(`Downloading ${att.name}...`);
      return;
    }
    onDownloadDocument(
      att.name,
      `Shared by ${msg.senderName}\nConversation: ${activeThread?.name || 'Direct Chat'}\n\n${msg.text || 'Attached document'}`,
    );
  }

  async function handleStartRecording() {
    if (isRecording) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      triggerToast('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recordCancelRef.current = false;
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const duration = formatSeconds(recordingSecRef.current);
        setIsRecording(false);
        setRecordingSec(0);
        if (recordCancelRef.current || audioChunksRef.current.length === 0) return;

        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        deliverMessage({
          text: '',
          attachment: {
            name: `Voice_note_${duration.replace(':', 'm')}s.webm`,
            size: formatBytes(blob.size),
            sizeBytes: blob.size,
            fileType: 'audio',
            url,
          },
          audioDuration: duration,
        });
      };

      recordingSecRef.current = 0;
      setRecordingSec(0);
      setIsRecording(true);
      recorder.start();
      recordTimerRef.current = window.setInterval(() => {
        recordingSecRef.current += 1;
        setRecordingSec(recordingSecRef.current);
      }, 1000);
    } catch {
      triggerToast('Microphone access denied. Allow microphone permission to record voice notes.');
    }
  }

  function handleStopRecording(cancel: boolean) {
    recordCancelRef.current = cancel;
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      setIsRecording(false);
      setRecordingSec(0);
    }
    if (cancel) triggerToast('Voice recording discarded.');
  }

  function stopAnyAudioPlayback() {
    if (simAudioTimerRef.current) {
      window.clearInterval(simAudioTimerRef.current);
      simAudioTimerRef.current = null;
    }
    if (audioElemRef.current) {
      audioElemRef.current.pause();
      audioElemRef.current = null;
    }
    setPlayingAudioId(null);
  }

  function handleTogglePlayAudio(msg: StudentChatMessage) {
    if (playingAudioId === msg.id) {
      stopAnyAudioPlayback();
      return;
    }
    stopAnyAudioPlayback();
    setPlayingAudioId(msg.id);
    setAudioProgressMap((prev) => ({
      ...prev,
      [msg.id]: prev[msg.id] && prev[msg.id] < 100 ? prev[msg.id] : 0,
    }));

    if (msg.audioUrl) {
      try {
        const audio = new Audio(msg.audioUrl);
        audio.playbackRate = playbackSpeed;
        audioElemRef.current = audio;
        audio.ontimeupdate = () => {
          if (!audio.duration || !Number.isFinite(audio.duration)) return;
          const pct = Math.min(100, (audio.currentTime / audio.duration) * 100);
          setAudioProgressMap((prev) => ({ ...prev, [msg.id]: pct }));
        };
        audio.onended = () => {
          setPlayingAudioId(null);
          setAudioProgressMap((prev) => ({ ...prev, [msg.id]: 0 }));
          audioElemRef.current = null;
        };
        audio.onerror = () => {
          audioElemRef.current = null;
          setPlayingAudioId(null);
          triggerToast('Unable to play this voice note.');
        };
        void audio.play().catch(() => {
          audioElemRef.current = null;
          setPlayingAudioId(null);
          triggerToast('Audio playback was blocked by the browser.');
        });
        return;
      } catch {
        // Fall through to simulated progress playback
      }
    }

    const totalSec = parseDurationSec(msg.audioDuration);
    const stepMs = 150;
    simAudioTimerRef.current = window.setInterval(() => {
      setAudioProgressMap((prev) => {
        const current = prev[msg.id] || 0;
        const inc = (stepMs / 1000 / totalSec) * 100 * playbackSpeed;
        const next = current + inc;
        if (next >= 100) {
          if (simAudioTimerRef.current) {
            window.clearInterval(simAudioTimerRef.current);
            simAudioTimerRef.current = null;
          }
          setPlayingAudioId(null);
          return { ...prev, [msg.id]: 0 };
        }
        return { ...prev, [msg.id]: next };
      });
    }, stepMs);
  }

  function handleToggleReaction(msg: StudentChatMessage, emoji: string) {
    if (!activeThread) return;
    const myKey = bundle.student.profileId || 'me';
    setThreads((prev) =>
      prev.map((t) =>
        t.id !== activeThread.id
          ? t
          : {
              ...t,
              messages: t.messages.map((m) => {
                if (m.id !== msg.id) return m;
                const nextReactions = { ...(m.reactions || {}) };
                const arr = [...(nextReactions[emoji] || [])];
                if (arr.includes(myKey)) {
                  const filtered = arr.filter((x) => x !== myKey);
                  if (filtered.length > 0) nextReactions[emoji] = filtered;
                  else delete nextReactions[emoji];
                } else {
                  nextReactions[emoji] = [...arr, myKey];
                }
                return {
                  ...m,
                  reactions: Object.keys(nextReactions).length > 0 ? nextReactions : undefined,
                };
              }),
            },
      ),
    );
    setActiveMessageMenuId(null);
    if (isUuid(activeThread.id) && isUuid(msg.id)) {
      startTransition(async () => {
        await toggleStudentChatReactionAction(
          bundle.school.slug,
          activeThread.id,
          msg.id,
          emoji,
        );
      });
    }
  }

  function handleSaveEdit(msg: StudentChatMessage) {
    if (!activeThread) return;
    const clean = editingText.trim();
    if (!clean) {
      triggerToast('Edited message cannot be empty.');
      return;
    }
    setThreads((prev) =>
      prev.map((t) =>
        t.id !== activeThread.id
          ? t
          : {
              ...t,
              messages: t.messages.map((m) =>
                m.id === msg.id ? { ...m, text: clean, isEdited: true } : m,
              ),
              lastPreview:
                t.messages[t.messages.length - 1]?.id === msg.id ? clean : t.lastPreview,
            },
      ),
    );
    setEditingMsgId(null);
    setEditingText('');
    triggerToast('Message updated.');
    if (isUuid(activeThread.id) && isUuid(msg.id)) {
      startTransition(async () => {
        await editStudentChatMessageAction(bundle.school.slug, activeThread.id, msg.id, clean);
      });
    }
  }

  function handleConfirmDelete(msg: StudentChatMessage) {
    if (!activeThread) return;
    setThreads((prev) =>
      prev.map((t) =>
        t.id !== activeThread.id
          ? t
          : {
              ...t,
              messages: t.messages.map((m) =>
                m.id === msg.id
                  ? {
                      ...m,
                      isDeleted: true,
                      text: 'This message was deleted',
                      attachment: undefined,
                      audioDuration: undefined,
                      reactions: undefined,
                    }
                  : m,
              ),
              lastPreview:
                t.messages[t.messages.length - 1]?.id === msg.id
                  ? 'Message deleted'
                  : t.lastPreview,
            },
      ),
    );
    setConfirmDeleteId(null);
    setActiveMessageMenuId(null);
    triggerToast('Message deleted.');
    if (isUuid(activeThread.id) && isUuid(msg.id)) {
      startTransition(async () => {
        await deleteStudentChatMessageAction(bundle.school.slug, activeThread.id, msg.id);
      });
    }
  }

  async function handleCopyMessage(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      triggerToast('Message copied to clipboard.');
    } catch {
      triggerToast('Could not copy message.');
    }
    setActiveMessageMenuId(null);
  }

  function handleToggleThreadFlag(field: 'isPinned' | 'isMuted') {
    if (!activeThread) return;
    const nextVal = !activeThread[field];
    setThreads((prev) =>
      prev.map((t) => (t.id === activeThread.id ? { ...t, [field]: nextVal } : t)),
    );
    setShowThreadMenu(false);
    triggerToast(
      field === 'isPinned'
        ? nextVal
          ? `Pinned "${activeThread.name}".`
          : `Unpinned "${activeThread.name}".`
        : nextVal
        ? `Muted notifications for "${activeThread.name}".`
        : `Unmuted notifications for "${activeThread.name}".`,
    );
    if (isUuid(activeThread.id)) {
      startTransition(async () => {
        await toggleStudentChatThreadFlagAction(
          bundle.school.slug,
          activeThread.id,
          field === 'isPinned' ? 'is_pinned' : 'is_muted',
          nextVal,
        );
      });
    }
  }

  function handleMarkThreadUnread() {
    if (!activeThread) return;
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id ? { ...t, unreadCount: Math.max(1, t.unreadCount) } : t,
      ),
    );
    setShowThreadMenu(false);
    setMobileShowChat(false);
    triggerToast(`Marked "${activeThread.name}" as unread.`);
  }

  function handleExportTranscript() {
    if (!activeThread) return;
    setShowThreadMenu(false);
    const body = activeThread.messages
      .map((m) => {
        const meta = `[${m.dateLabel || 'Recent'} ${m.time}] ${m.senderName}:`;
        const content = m.isDeleted
          ? '(message deleted)'
          : m.text || (m.attachment ? `[Attachment: ${m.attachment.name}]` : m.audioDuration ? `[Voice Note: ${m.audioDuration}]` : '');
        return `${meta} ${content}`;
      })
      .join('\n');
    onDownloadDocument(
      `Chat Transcript — ${activeThread.name}`,
      body || 'No messages in this conversation yet.',
    );
  }

  function handleSubmitCallRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread || !callModalMode) return;
    const label = callModalMode === 'video' ? 'Video Consultation' : 'Audio Office-Hours Call';
    const topicText = callTopic.trim() ? ` · Topic: ${callTopic.trim()}` : '';
    deliverMessage({
      text: `${label} Request — Preferred time: ${callSlot}${topicText}. Please let me know if this slot works.`,
    });
    setCallModalMode(null);
    setCallTopic('');
    triggerToast(`${label} request sent to ${activeThread.name}.`);
  }

  function handleCycleSearchMatch(dir: 1 | -1) {
    if (inChatMatches.length === 0) return;
    const nextIdx = (inChatMatchIdx + dir + inChatMatches.length) % inChatMatches.length;
    setInChatMatchIdx(nextIdx);
    scrollToMessage(inChatMatches[nextIdx]);
  }

  const categoryBadgeColor = (cat: StudentAnnouncementItem['category']) => {
    switch (cat) {
      case 'Urgent':
        return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
      case 'Academics':
        return 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
      case 'Events':
        return 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300';
      case 'Sports':
        return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
      default:
        return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Floating bounded toast */}
      {chatToast && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 px-4 py-2.5 rounded-xl bg-[#0B2253] text-white text-xs font-semibold shadow-xl flex items-center justify-between gap-2.5 border border-amber-400/30 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[#F5B700] shrink-0" />
            <span className="min-w-0">{chatToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setChatToast(null)}
            className="p-0.5 rounded hover:bg-white/10 shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Breadcrumb + Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            Student Portal / Messages /{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {commTab === 'announcements'
                ? 'Announcements'
                : commTab === 'messages'
                ? 'Direct Chat'
                : commTab === 'groups'
                ? 'Study Groups'
                : 'Teachers & Staff'}
            </span>
          </p>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-1">
            {commTab === 'announcements'
              ? 'School Announcements'
              : commTab === 'messages'
              ? 'Direct Messages & Chat'
              : commTab === 'groups'
              ? 'Study Groups & Clubs'
              : 'Teachers & Faculty Directory'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {commTab === 'announcements'
              ? `Official circulars, academic notices, and updates for ${bundle.student.currentTerm}`
              : `Connect directly with teachers, classmates, and study groups for ${bundle.student.currentTerm}`}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2.5 w-full sm:w-auto shrink-0 no-print">
          {commTab === 'announcements' ? (
            <>
              <button
                type="button"
                onClick={() => setShowNotifPrefs(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Preferences</span>
                <span className="hidden sm:inline">Notification Preferences</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onDownloadDocument(
                    `${bundle.school.name} — Term 1 Official Circulars`,
                    announcements
                      .map((a) => `[${a.dateLabel}] ${a.title}\nBy: ${a.author}\n${a.fullBody}\n`)
                      .join('\n---\n\n'),
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors shadow-xs whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">All Circulars</span>
                <span className="hidden sm:inline">Download All Circulars</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setNewChatSearch('');
                  setShowNewChatModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors shadow-xs whitespace-nowrap"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
                New Chat
              </button>
              <button
                type="button"
                onClick={() => setShowChatSettingsModal(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5 shrink-0" />
                Chat Settings
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Unified 4-Tab Bar */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-none -mx-1 px-1">
        {(
          [
            { id: 'announcements', label: 'Announcements' },
            {
              id: 'messages',
              label: 'Direct Messages',
              badge: totalUnreadChat > 0 ? totalUnreadChat : undefined,
            },
            { id: 'groups', label: `Study Groups (${studyGroups.length})` },
            { id: 'staff', label: 'Teachers & Staff' },
          ] as Array<{ id: CommTab; label: string; badge?: number }>
        ).map((tab) => {
          const active = commTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setCommTab(tab.id);
                if (tab.id !== 'messages') setMobileShowChat(false);
              }}
              className={cn(
                'pb-3 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors flex items-center gap-1.5',
                active
                  ? 'border-[#F5B700] text-slate-900 dark:text-white font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
              )}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#F5B700] text-[#0B2253] text-[10px] font-extrabold tabular-nums">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SCHOOL ANNOUNCEMENTS */}
      {commTab === 'announcements' && (
        <div className="space-y-4 sm:space-y-5">
          {/* Category Filter Chips + Search + Sort */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none -mx-1 px-1 pb-0.5 flex-nowrap sm:flex-wrap">
              {(
                ['All', 'Urgent', 'Academics', 'Events', 'Sports', 'General'] as AnnouncementCategory[]
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={cn(
                    'px-3 py-1.5 rounded-full text-xs font-semibold transition-colors border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0',
                    categoryFilter === cat
                      ? 'bg-[#0B2253] text-white border-[#0B2253]'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800',
                  )}
                >
                  {cat === 'Urgent' && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={annSearch}
                  onChange={(e) => setAnnSearch(e.target.value)}
                  placeholder="Search announcements..."
                  className="w-full h-9 pl-8 pr-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                />
                {annSearch && (
                  <button
                    type="button"
                    onClick={() => setAnnSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Clear announcement search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
                className="w-full sm:w-auto h-9 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <option value="newest">Sort: Newest First</option>
                <option value="oldest">Sort: Oldest First</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left Feed */}
            <div className="xl:col-span-8 space-y-4">
              {filteredAnnouncements.length === 0 ? (
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2.5">
                  <Bell className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    No announcements match your filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilter('All');
                      setAnnSearch('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B2253] text-white text-xs font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Filters
                  </button>
                </div>
              ) : (
                filteredAnnouncements.map((item) => (
                  <article
                    key={item.id}
                    className={cn(
                      'rounded-xl border p-4 sm:p-5 transition-shadow hover:shadow-sm',
                      item.isPinned
                        ? 'bg-amber-50/70 dark:bg-amber-950/20 border-[#F5B700]/70'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        {item.isPinned && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 text-[10px] font-bold uppercase tracking-wide">
                            <Pin className="w-3 h-3" />
                            Pinned
                          </span>
                        )}
                        <span
                          className={cn(
                            'px-2.5 py-0.5 rounded-full text-[11px] font-semibold',
                            categoryBadgeColor(item.category),
                          )}
                        >
                          {item.category}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium">
                          {item.typeTag}
                        </span>
                      </div>
                      <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        {item.dateLabel}
                        {item.acknowledged && (
                          <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                        )}
                      </span>
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.author}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2.5 leading-relaxed">
                      {item.summary}
                    </p>

                    <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      {item.attachmentName ? (
                        <button
                          type="button"
                          onClick={() =>
                            onDownloadDocument(
                              item.attachmentName || item.title,
                              `${item.title}\nIssued by: ${item.author}\nDate: ${item.dateLabel}\n\n${item.fullBody}`,
                            )
                          }
                          className="inline-flex items-center gap-2 px-3 py-2 sm:py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#0B2253] min-w-0 max-w-full"
                        >
                          <FileText className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span className="truncate">
                            {item.attachmentName}{' '}
                            <span className="text-slate-400">({item.attachmentSize})</span>
                          </span>
                          <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      ) : (
                        <span className="hidden sm:block" />
                      )}

                      <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:ml-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedNotice(item)}
                          className={cn(
                            'inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap',
                            item.isPinned
                              ? 'bg-[#F5B700] hover:bg-amber-400 text-[#0B2253]'
                              : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50',
                          )}
                        >
                          Read Notice
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                        <button
                          type="button"
                          disabled={item.acknowledged || isPending}
                          onClick={() => handleAcknowledge(item.id)}
                          className={cn(
                            'inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap',
                            item.acknowledged
                              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50',
                          )}
                        >
                          {item.acknowledged ? 'Acknowledged' : 'Acknowledge'}
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>

            {/* Right Rail (side-by-side 2-col on tablets, stacked on xl desktop) */}
            <div className="xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 sm:gap-5">
              {/* Pinned Quick Alerts */}
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Pinned Quick Alerts
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Essential school dates &amp; reminders
                </p>

                <div className="mt-4 space-y-3">
                  {[
                    {
                      icon: Calendar,
                      tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
                      title: 'Term 2 Resumes: Jan 8, 2027',
                      desc: 'Classes commence 07:45 AM · Full uniform required',
                    },
                    {
                      icon: FileText,
                      tone: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
                      title: 'Report Cards Release: Dec 21, 2026',
                      desc: 'Now available on portal',
                    },
                    {
                      icon: Calendar,
                      tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
                      title: 'Boarders Return: Jan 7, 2027',
                      desc: 'Report by 04:00 PM to hostel',
                    },
                    {
                      icon: Clock,
                      tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                      title: 'Office Hours: Mon-Fri 8AM-4PM',
                      desc: 'Administrative desk open',
                    },
                  ].map((alert) => {
                    const Icon = alert.icon;
                    return (
                      <div key={alert.title} className="flex items-start gap-3">
                        <div
                          className={cn(
                            'w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5',
                            alert.tone,
                          )}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {alert.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {alert.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Official Circulars */}
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Recent Official Circulars
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Downloadable PDF documents
                </p>

                <div className="mt-4 space-y-2.5">
                  {(showAllCirculars ? OFFICIAL_CIRCULARS : OFFICIAL_CIRCULARS.slice(0, 4)).map(
                    (doc) => (
                      <div
                        key={doc.name}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {doc.name}
                            </p>
                            <p className="text-[11px] text-slate-400">{doc.size}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onDownloadDocument(
                              doc.name,
                              `${bundle.school.name}\nOfficial Circular Document: ${doc.name}\nAcademic Year: ${bundle.student.academicYear}\nIssued to: ${bundle.student.fullName} (${bundle.student.admissionNumber})`,
                            )
                          }
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#0B2253] hover:bg-white dark:hover:bg-slate-800 shrink-0"
                          aria-label={`Download ${doc.name}`}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ),
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllCirculars((prev) => !prev)}
                  className="mt-4 text-xs font-semibold text-[#0B2253] dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                >
                  {showAllCirculars
                    ? 'Show Fewer Circulars'
                    : `View All Circulars (${OFFICIAL_CIRCULARS.length})`}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DIRECT MESSAGES & CHAT (Master-detail responsive!) */}
      {commTab === 'messages' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden h-[calc(100vh-250px)] min-h-[520px] max-h-[760px] shadow-xs">
          {/* Left Thread List */}
          <div
            className={cn(
              'lg:col-span-4 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-h-0',
              mobileShowChat ? 'hidden lg:flex' : 'flex',
            )}
          >
            <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Search messages or people..."
                  className="w-full h-9 pl-8 pr-8 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                />
                {chatSearch && (
                  <button
                    type="button"
                    onClick={() => setChatSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label="Clear chat search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                {(['All', 'Unread', 'Teachers', 'Groups'] as ChatFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setChatFilter(f)}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors border whitespace-nowrap shrink-0',
                      chatFilter === f
                        ? 'bg-[#0B2253] text-white border-[#0B2253]'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800',
                    )}
                  >
                    {f === 'Unread' ? `Unread${totalUnreadChat > 0 ? ` (${totalUnreadChat})` : ''}` : f}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto min-h-0">
              {sortedAndFilteredThreads.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    No conversations found
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setChatFilter('All');
                      setChatSearch('');
                    }}
                    className="text-xs font-bold text-[#0B2253] dark:text-amber-400 hover:underline"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                sortedAndFilteredThreads.map((t) => {
                  const selected = activeThread?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectThread(t.id)}
                      className={cn(
                        'w-full text-left p-3.5 sm:p-4 flex items-start gap-3 transition-colors border-l-4',
                        selected
                          ? 'bg-amber-50/70 dark:bg-amber-950/20 border-l-[#F5B700]'
                          : 'border-l-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50',
                      )}
                    >
                      <div className="relative shrink-0">
                        <div className="w-10 h-10 rounded-full bg-[#0B2253] text-white flex items-center justify-center text-xs font-bold">
                          {t.initials}
                        </div>
                        {t.online && (
                          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                            <span className="truncate">{t.name}</span>
                            {t.isPinned && (
                              <Pin className="w-3 h-3 text-[#F5B700] shrink-0" />
                            )}
                            {t.isMuted && (
                              <BellOff className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                          </p>
                          <span className="text-[10px] sm:text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                            {t.lastTime}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {t.subtitle}
                        </p>
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                            {t.lastPreview}
                          </p>
                          {t.unreadCount > 0 ? (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#F5B700] text-[#0B2253] text-[10px] font-extrabold flex items-center justify-center tabular-nums shrink-0">
                              {t.unreadCount}
                            </span>
                          ) : (
                            <CheckCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Conversation Canvas */}
          {activeThread ? (
            <div
              className={cn(
                'lg:col-span-8 flex flex-col bg-slate-50/40 dark:bg-slate-950/30 min-h-0 relative',
                mobileShowChat ? 'flex' : 'hidden lg:flex',
              )}
            >
              {/* Conversation Header */}
              <div className="px-3.5 sm:px-5 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="lg:hidden p-1.5 -ml-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowThreadInfoModal(true)}
                    className="flex items-center gap-2.5 min-w-0 text-left group"
                  >
                    <div className="relative shrink-0">
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#0B2253] text-white flex items-center justify-center text-xs font-bold">
                        {activeThread.initials}
                      </div>
                      {activeThread.online && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5 group-hover:text-[#0B2253] dark:group-hover:text-amber-400">
                        <span className="truncate">{activeThread.name}</span>
                        {activeThread.isPinned && (
                          <Pin className="w-3 h-3 text-[#F5B700] shrink-0" />
                        )}
                        {activeThread.isMuted && (
                          <BellOff className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {activeThread.statusText}
                      </p>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowInChatSearch((v) => !v);
                      setInChatQuery('');
                      setInChatMatchIdx(0);
                    }}
                    className={cn(
                      'p-2 rounded-lg border transition-colors',
                      showInChatSearch
                        ? 'bg-[#0B2253] text-white border-[#0B2253]'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800',
                    )}
                    aria-label="Search conversation"
                    title="Search in conversation"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCallModalMode('audio')}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    aria-label="Request audio call"
                    title="Request audio office-hours call"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCallModalMode('video')}
                    className="hidden sm:inline-flex p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    aria-label="Request video consultation"
                    title="Request video consultation"
                  >
                    <Video className="w-4 h-4" />
                  </button>

                  {/* Thread Options Dropdown */}
                  <div className="relative" ref={threadMenuRef}>
                    <button
                      type="button"
                      onClick={() => setShowThreadMenu((v) => !v)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      aria-label="Conversation options"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {showThreadMenu && (
                      <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-30 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setShowThreadMenu(false);
                            setCallModalMode('video');
                          }}
                          className="sm:hidden w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Video className="w-3.5 h-3.5 text-slate-400" />
                          Request Video Call
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowThreadMenu(false);
                            setShowThreadInfoModal(true);
                          }}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Info className="w-3.5 h-3.5 text-slate-400" />
                          Conversation Info
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleThreadFlag('isPinned')}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {activeThread.isPinned ? (
                            <>
                              <PinOff className="w-3.5 h-3.5 text-slate-400" />
                              Unpin Conversation
                            </>
                          ) : (
                            <>
                              <Pin className="w-3.5 h-3.5 text-slate-400" />
                              Pin Conversation
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleThreadFlag('isMuted')}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {activeThread.isMuted ? (
                            <>
                              <Bell className="w-3.5 h-3.5 text-slate-400" />
                              Unmute Notifications
                            </>
                          ) : (
                            <>
                              <BellOff className="w-3.5 h-3.5 text-slate-400" />
                              Mute Notifications
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleMarkThreadUnread}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Check className="w-3.5 h-3.5 text-slate-400" />
                          Mark as Unread
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowThreadMenu(false);
                            void refreshActiveThread(false);
                          }}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <RefreshCw
                            className={cn('w-3.5 h-3.5 text-slate-400', isRefreshing && 'animate-spin')}
                          />
                          Refresh Messages
                        </button>
                        <button
                          type="button"
                          onClick={handleExportTranscript}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5 text-slate-400" />
                          Export Transcript
                        </button>
                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                        <button
                          type="button"
                          onClick={() => {
                            setShowThreadMenu(false);
                            setShowChatSettingsModal(true);
                          }}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Settings className="w-3.5 h-3.5 text-slate-400" />
                          Chat Settings
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* In-Conversation Search Bar */}
              {showInChatSearch && (
                <div className="px-3.5 sm:px-5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={inChatQuery}
                    onChange={(e) => {
                      setInChatQuery(e.target.value);
                      setInChatMatchIdx(0);
                    }}
                    placeholder="Find in this conversation..."
                    className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 focus:outline-none min-w-0"
                  />
                  {inChatQuery.trim() && (
                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums whitespace-nowrap">
                      {inChatMatches.length > 0
                        ? `${inChatMatchIdx + 1}/${inChatMatches.length}`
                        : '0/0'}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={inChatMatches.length === 0}
                    onClick={() => handleCycleSearchMatch(-1)}
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
                    aria-label="Previous match"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={inChatMatches.length === 0}
                    onClick={() => handleCycleSearchMatch(1)}
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
                    aria-label="Next match"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowInChatSearch(false);
                      setInChatQuery('');
                    }}
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                    aria-label="Close search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Message Stream */}
              <div
                ref={messageStreamRef}
                onScroll={handleMessageStreamScroll}
                className="flex-1 p-3.5 sm:p-5 space-y-3.5 overflow-y-auto min-h-0"
              >
                {activeThread.messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4 space-y-2">
                    <div className="w-12 h-12 rounded-full bg-[#0B2253]/10 dark:bg-amber-400/10 flex items-center justify-center">
                      <MessageSquarePlus className="w-5 h-5 text-[#0B2253] dark:text-amber-400" />
                    </div>
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                      Start chatting with {activeThread.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                      Send a question about coursework, attach a document, or record a quick voice note below.
                    </p>
                  </div>
                ) : (
                  activeThread.messages.map((msg, idx) => {
                    const currentLabel = msg.dateLabel || 'Recent';
                    const prevLabel =
                      idx > 0 ? activeThread.messages[idx - 1].dateLabel || 'Recent' : null;
                    const showDateDivider = idx === 0 || currentLabel !== prevLabel;
                    const isPlaying = playingAudioId === msg.id;
                    const progressPct = audioProgressMap[msg.id] || 0;
                    const isEditing = editingMsgId === msg.id;
                    const isMenuOpen = activeMessageMenuId === msg.id;
                    const isConfirmingDelete = confirmDeleteId === msg.id;

                    return (
                      <div key={msg.id} id={`chat-msg-${msg.id}`} className="space-y-3">
                        {showDateDivider && (
                          <div className="flex justify-center">
                            <span className="px-3 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 shadow-2xs">
                              {currentLabel}
                            </span>
                          </div>
                        )}

                        <div
                          className={cn(
                            'group flex items-end gap-2',
                            msg.isMe ? 'justify-end' : 'justify-start',
                          )}
                        >
                          {!msg.isMe && (
                            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#0B2253] text-white flex items-center justify-center text-[10px] sm:text-[11px] font-bold shrink-0">
                              {getInitials(msg.senderName || activeThread.name)}
                            </div>
                          )}

                          <div
                            className={cn(
                              'relative max-w-[85%] sm:max-w-[75%] lg:max-w-lg rounded-2xl px-3.5 sm:px-4 py-2.5 sm:py-3 border shadow-2xs transition-all',
                              msg.isMe
                                ? 'bg-amber-50 dark:bg-amber-950/35 border-[#F5B700]/45 text-slate-800 dark:text-slate-100 rounded-br-xs'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-xs',
                              highlightedMsgId === msg.id && 'ring-2 ring-[#F5B700]',
                            )}
                          >
                            {/* Message Action Trigger */}
                            {!msg.isDeleted && !isEditing && (
                              <div
                                className={cn(
                                  'absolute -top-3 z-10 transition-opacity',
                                  msg.isMe ? 'left-2' : 'right-2',
                                  isMenuOpen
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100',
                                )}
                              >
                                <div className="inline-flex items-center gap-0.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-md px-1 py-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleReaction(msg, '👍')}
                                    className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-xs leading-none"
                                    aria-label="Thumbs up"
                                  >
                                    👍
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyingTo(msg);
                                      composerInputRef.current?.focus();
                                    }}
                                    className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300"
                                    aria-label="Reply to message"
                                  >
                                    <Reply className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveMessageMenuId((prev) =>
                                        prev === msg.id ? null : msg.id,
                                      )
                                    }
                                    className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300"
                                    aria-label="More message actions"
                                  >
                                    <MoreVertical className="w-3 h-3" />
                                  </button>
                                </div>

                                {isMenuOpen && (
                                  <div
                                    className={cn(
                                      'mt-1 w-48 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 text-xs',
                                      msg.isMe ? 'origin-top-left' : 'right-0 origin-top-right',
                                    )}
                                  >
                                    <div className="flex items-center justify-between px-2.5 pb-1.5 mb-1 border-b border-slate-100 dark:border-slate-800">
                                      {QUICK_REACTIONS.map((emoji) => (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={() => handleToggleReaction(msg, emoji)}
                                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-sm leading-none"
                                        >
                                          {emoji}
                                        </button>
                                      ))}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplyingTo(msg);
                                        setActiveMessageMenuId(null);
                                        composerInputRef.current?.focus();
                                      }}
                                      className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                                    >
                                      <Reply className="w-3.5 h-3.5 text-slate-400" />
                                      Reply
                                    </button>
                                    {msg.text && (
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyMessage(msg.text)}
                                        className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                                      >
                                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                                        Copy Text
                                      </button>
                                    )}
                                    {msg.isMe && msg.text && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingMsgId(msg.id);
                                          setEditingText(msg.text);
                                          setActiveMessageMenuId(null);
                                        }}
                                        className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                                      >
                                        <Pencil className="w-3.5 h-3.5 text-slate-400" />
                                        Edit Message
                                      </button>
                                    )}
                                    {msg.isMe && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setConfirmDeleteId(msg.id);
                                          setActiveMessageMenuId(null);
                                        }}
                                        className="w-full px-3 py-1.5 flex items-center gap-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Sender name for incoming messages */}
                            {!msg.isMe && (
                              <p className="text-[11px] font-bold text-[#0B2253] dark:text-amber-400 mb-1">
                                {msg.senderName}
                              </p>
                            )}

                            {/* Reply-to quote */}
                            {msg.replyTo && !msg.isDeleted && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (msg.replyTo?.id) scrollToMessage(msg.replyTo.id);
                                }}
                                className="w-full text-left mb-2 pl-2.5 pr-2 py-1.5 rounded-lg bg-slate-900/5 dark:bg-white/5 border-l-2 border-[#0B2253] dark:border-amber-400 text-[11px] hover:opacity-85 transition-opacity"
                              >
                                <p className="font-bold text-slate-700 dark:text-slate-200 truncate">
                                  {msg.replyTo.senderName}
                                </p>
                                <p className="text-slate-500 dark:text-slate-400 truncate">
                                  {msg.replyTo.content}
                                </p>
                              </button>
                            )}

                            {/* Inline edit mode */}
                            {isEditing ? (
                              <div className="space-y-2">
                                <textarea
                                  rows={2}
                                  autoFocus
                                  value={editingText}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      handleSaveEdit(msg);
                                    }
                                  }}
                                  className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-[#0B2253]/40 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                                />
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingMsgId(null)}
                                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEdit(msg)}
                                    className="px-2.5 py-1 rounded-md bg-[#0B2253] text-white text-[11px] font-bold"
                                  >
                                    Save
                                  </button>
                                </div>
                              </div>
                            ) : msg.isDeleted ? (
                              <p className="text-xs italic text-slate-400 dark:text-slate-500">
                                This message was deleted
                              </p>
                            ) : (
                              msg.text && (
                                <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                                  {renderHighlightedText(msg.text, inChatQuery)}
                                </p>
                              )
                            )}

                            {/* Attachment card / Image preview */}
                            {msg.attachment && !msg.isDeleted && (
                              <div className="mt-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 overflow-hidden">
                                {msg.attachment.fileType === 'image' && msg.attachment.url && (
                                  <div className="max-h-56 overflow-hidden bg-slate-100 dark:bg-slate-900">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={msg.attachment.url}
                                      alt={msg.attachment.name}
                                      className="w-full h-full max-h-56 object-cover"
                                    />
                                  </div>
                                )}
                                <div className="p-2.5 sm:p-3 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                                      {msg.attachment.fileType === 'image' ? (
                                        <ImageIcon className="w-4 h-4" />
                                      ) : (
                                        <FileText className="w-4 h-4" />
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                        {msg.attachment.name}
                                      </p>
                                      <p className="text-[11px] text-slate-500 uppercase">
                                        {msg.attachment.size} · {msg.attachment.fileType}
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadAttachment(msg)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#0B2253] shrink-0"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Download</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Voice note player */}
                            {msg.audioDuration && !msg.isDeleted && (
                              <div className="mt-1 flex items-center gap-2.5 py-1">
                                <button
                                  type="button"
                                  onClick={() => handleTogglePlayAudio(msg)}
                                  className="w-8 h-8 rounded-full bg-[#0B2253] hover:bg-[#133273] text-white flex items-center justify-center shrink-0 transition-colors"
                                  aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
                                >
                                  {isPlaying ? (
                                    <Pause className="w-3.5 h-3.5" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 ml-0.5" />
                                  )}
                                </button>
                                <div className="flex items-center gap-0.5 h-6">
                                  {WAVEFORM_BARS.map((h, i) => {
                                    const barPct = ((i + 1) / WAVEFORM_BARS.length) * 100;
                                    const activeBar =
                                      progressPct > 0 ? barPct <= progressPct : i < 6 && !isPlaying;
                                    return (
                                      <span
                                        key={`${msg.id}-bar-${i}`}
                                        className={cn(
                                          'w-1 rounded-full transition-colors',
                                          activeBar
                                            ? 'bg-[#0B2253] dark:bg-amber-400'
                                            : 'bg-slate-300 dark:bg-slate-600',
                                        )}
                                        style={{ height: `${h}px` }}
                                      />
                                    );
                                  })}
                                </div>
                                <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                                  {progressPct > 0
                                    ? formatSeconds(
                                        (parseDurationSec(msg.audioDuration) * progressPct) / 100,
                                      )
                                    : msg.audioDuration}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPlaybackSpeedIdx((prev) => {
                                      const next = (prev + 1) % PLAYBACK_SPEEDS.length;
                                      if (audioElemRef.current) {
                                        audioElemRef.current.playbackRate = PLAYBACK_SPEEDS[next];
                                      }
                                      return next;
                                    })
                                  }
                                  className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 shrink-0 tabular-nums"
                                  title="Change playback speed"
                                >
                                  {playbackSpeed.toFixed(1)}x
                                </button>
                              </div>
                            )}

                            {/* Delete confirmation bar */}
                            {isConfirmingDelete && (
                              <div className="mt-2 pt-2 border-t border-rose-200/70 dark:border-rose-800/60 flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-rose-700 dark:text-rose-300">
                                  Delete this message?
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-600 font-semibold"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmDelete(msg)}
                                    className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Reactions row */}
                            {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                              <div className="mt-2 flex flex-wrap items-center gap-1">
                                {Object.entries(msg.reactions).map(([emoji, users]) => {
                                  const reactedByMe = users.includes(
                                    bundle.student.profileId || 'me',
                                  );
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => handleToggleReaction(msg, emoji)}
                                      className={cn(
                                        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] border transition-colors',
                                        reactedByMe
                                          ? 'bg-[#0B2253]/10 border-[#0B2253]/30 text-[#0B2253] dark:bg-amber-400/20 dark:border-amber-400/50 dark:text-amber-300 font-bold'
                                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300',
                                      )}
                                    >
                                      <span>{emoji}</span>
                                      <span className="tabular-nums">{users.length}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {/* Footer metadata */}
                            <div className="mt-1.5 flex items-center justify-end gap-1.5 text-[10px] sm:text-[11px] text-slate-400">
                              {!msg.isDeleted && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveMessageMenuId((prev) =>
                                      prev === msg.id ? null : msg.id,
                                    )
                                  }
                                  className="sm:hidden mr-auto text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-medium"
                                >
                                  Actions
                                </button>
                              )}
                              {msg.isEdited && <span className="italic">Edited</span>}
                              <span>{msg.time}</span>
                              {msg.isMe && !msg.isDeleted && readReceiptsEnabled && (
                                <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Scroll-to-bottom button */}
              {showScrollBottom && (
                <button
                  type="button"
                  onClick={() => scrollToBottom(true)}
                  className="absolute bottom-20 right-4 sm:right-6 z-20 p-2 rounded-full bg-[#0B2253] text-white shadow-lg border border-white/20 hover:bg-[#133273] transition-colors"
                  aria-label="Scroll to latest message"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
              )}

              {/* Composer Reply / Attachment preview bars */}
              {(replyingTo || pendingAttachment) && (
                <div className="px-3.5 sm:px-4 pt-2.5 pb-1 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
                  {replyingTo && (
                    <div className="flex items-center justify-between gap-2 pl-3 pr-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border-l-2 border-[#F5B700] text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 dark:text-slate-200 truncate">
                          Replying to {replyingTo.senderName}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 truncate">
                          {replyingTo.text ||
                            (replyingTo.attachment
                              ? `Attachment: ${replyingTo.attachment.name}`
                              : replyingTo.audioDuration
                              ? `Voice note (${replyingTo.audioDuration})`
                              : '')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyingTo(null)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
                        aria-label="Cancel reply"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {pendingAttachment && (
                    <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {pendingAttachment.fileType === 'image' && pendingAttachment.url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={pendingAttachment.url}
                            alt={pendingAttachment.name}
                            className="w-9 h-9 rounded object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded bg-rose-100 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {pendingAttachment.name}
                          </p>
                          <p className="text-[10px] text-slate-500 uppercase">
                            {pendingAttachment.size} · Ready to send
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingAttachment(null)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
                        aria-label="Remove attachment"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Message Composer / Live Voice Recorder */}
              <div className="p-3 sm:p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0 relative">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,.doc,.docx,.txt"
                  onChange={handleFilePicked}
                  className="hidden"
                />

                {isRecording ? (
                  <div className="flex items-center justify-between gap-3 h-10 px-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                    <div className="flex items-center gap-2.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
                      <span>Recording voice note…</span>
                      <span className="font-mono tabular-nums">{formatSeconds(recordingSec)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStopRecording(true)}
                        className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-700 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStopRecording(false)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B2253] text-white text-xs font-bold hover:bg-[#133273]"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        Send
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSendMessage} className="flex items-end gap-1.5 sm:gap-2">
                    {/* Emoji Picker Popover */}
                    <div className="relative shrink-0" ref={emojiPopoverRef}>
                      <button
                        type="button"
                        onClick={() => setShowEmojiPicker((v) => !v)}
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label="Insert emoji"
                      >
                        <Smile className="w-4 h-4 sm:w-5 sm:h-5" />
                      </button>
                      {showEmojiPicker && (
                        <div className="absolute bottom-12 left-0 w-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-2.5 z-30">
                          <div className="grid grid-cols-6 gap-1">
                            {EMOJI_GROUPS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                  setDraftText((prev) => `${prev}${emoji}`);
                                  composerInputRef.current?.focus();
                                }}
                                className="h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-base flex items-center justify-center transition-colors"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      aria-label="Attach file"
                      title="Attach PDF, document, or image"
                    >
                      <Paperclip className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>

                    <textarea
                      ref={composerInputRef}
                      rows={1}
                      value={draftText}
                      onChange={(e) => {
                        setDraftText(e.target.value);
                        e.target.style.height = '40px';
                        e.target.style.height = `${Math.min(110, e.target.scrollHeight)}px`;
                      }}
                      onKeyDown={(e) => {
                        if (enterToSend && e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          deliverMessage({ text: draftText, attachment: pendingAttachment });
                        }
                      }}
                      placeholder="Type a message..."
                      className="flex-1 min-h-[40px] max-h-[110px] py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B2253] resize-none leading-snug"
                    />

                    <button
                      type="button"
                      onClick={() => void handleStartRecording()}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      aria-label="Record voice message"
                      title="Record voice note"
                    >
                      <Mic className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>

                    <button
                      type="submit"
                      disabled={!draftText.trim() && !pendingAttachment}
                      className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 h-10 rounded-xl bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors disabled:opacity-45 shrink-0"
                      aria-label="Send message"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Send</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 3: STUDY GROUPS */}
      {commTab === 'groups' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {studyGroups.length === 0 ? (
            <div className="sm:col-span-2 xl:col-span-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              No study groups available yet.
            </div>
          ) : (
            studyGroups.map((group) => (
              <div
                key={group.id}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between min-w-0"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-[#0B2253] text-[#F5B700] flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                      {group.subtitle}
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-3 truncate">
                    {group.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                    Latest: {group.lastPreview}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectThread(group.id);
                    setCommTab('messages');
                  }}
                  className="mt-4 w-full py-2.5 sm:py-2 rounded-lg bg-[#0B2253] hover:bg-[#133273] text-white text-xs font-semibold transition-colors"
                >
                  Open Group Discussion
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: TEACHERS & STAFF DIRECTORY */}
      {commTab === 'staff' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {bundle.courses.map((c) => {
            const matchedContact = availableContacts.find((ct) =>
              ct.fullName.toLowerCase().includes(c.teacherName.split(' ').pop()?.toLowerCase() || ''),
            );
            return (
              <div
                key={c.id}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between min-w-0"
              >
                <div>
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-[#0B2253] text-white flex items-center justify-center text-sm font-bold shrink-0">
                      {c.teacherInitials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {c.teacherName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {c.subjectName} Faculty
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                    <p className="flex items-center gap-1.5 min-w-0">
                      <GraduationCap className="w-3.5 h-3.5 text-[#0B2253] dark:text-amber-400 shrink-0" />
                      <span className="truncate">{c.room}</span>
                    </p>
                    <p className="flex items-center gap-1.5 min-w-0">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">Office Hours: {c.teacherOfficeHours}</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void handleStartChatWithContact(
                      matchedContact || {
                        profileId: `course-teacher-${c.id}`,
                        fullName: c.teacherName,
                        role: 'teacher',
                        subtitle: `${c.subjectName} Faculty`,
                        initials: c.teacherInitials,
                        online: true,
                      },
                    );
                  }}
                  className="mt-4 w-full py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                >
                  Send Direct Message
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Read Full Notice Modal */}
      {selectedNotice && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 bg-[#0B2253] text-white flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-[#F5B700] font-bold">
                  {selectedNotice.category} · {selectedNotice.dateLabel}
                </p>
                <h3 className="text-sm sm:text-base font-bold mt-0.5 leading-snug">
                  {selectedNotice.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNotice(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close notice"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Issued by: {selectedNotice.author}
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                {selectedNotice.fullBody}
              </p>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedNotice(null)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Close
                </button>
                {!selectedNotice.acknowledged && (
                  <button
                    type="button"
                    onClick={() => {
                      handleAcknowledge(selectedNotice.id);
                      setSelectedNotice({ ...selectedNotice, acknowledged: true });
                    }}
                    className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold"
                  >
                    Acknowledge Receipt
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Notification Preferences Modal */}
      {showNotifPrefs && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold truncate">Announcement Preferences</h3>
              <button
                type="button"
                onClick={() => setShowNotifPrefs(false)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              {[
                { label: 'Email Official Circulars', val: prefEmail, set: setPrefEmail },
                { label: 'SMS Urgent Campus Alerts', val: prefSms, set: setPrefSms },
                { label: 'Only Push Urgent & Exam Alerts', val: prefUrgentOnly, set: setPrefUrgentOnly },
              ].map((row) => (
                <label key={row.label} className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {row.label}
                  </span>
                  <input
                    type="checkbox"
                    checked={row.val}
                    onChange={(e) => row.set(e.target.checked)}
                    className="w-4 h-4 accent-[#0B2253]"
                  />
                </label>
              ))}
              <button
                type="button"
                onClick={() => {
                  savePrefs({ prefEmail, prefSms, prefUrgentOnly });
                  setShowNotifPrefs(false);
                  triggerToast('Notification preferences saved.');
                }}
                className="w-full py-2.5 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold"
              >
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Chat Modal (Existing Threads + School Directory) */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold">Start a Conversation</h3>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={newChatSearch}
                  onChange={(e) => setNewChatSearch(e.target.value)}
                  placeholder="Search teachers, staff, or groups..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
            </div>
            <div className="p-4 space-y-4 overflow-y-auto">
              {filteredModalThreads.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                    Active Conversations
                  </p>
                  {filteredModalThreads.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        handleSelectThread(t.id);
                        setCommTab('messages');
                        setShowNewChatModal(false);
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-left"
                    >
                      <div className="w-9 h-9 rounded-full bg-[#0B2253] text-white flex items-center justify-center text-xs font-bold shrink-0">
                        {t.initials}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {t.name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{t.subtitle}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {filteredModalContacts.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                    School Faculty &amp; Staff
                  </p>
                  {filteredModalContacts.map((c) => (
                    <button
                      key={c.profileId}
                      type="button"
                      onClick={() => void handleStartChatWithContact(c)}
                      className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 flex items-center justify-center text-xs font-bold shrink-0">
                          {c.initials}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {c.fullName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{c.subtitle}</p>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-[#0B2253] dark:text-amber-400 shrink-0">
                        Chat
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {filteredModalThreads.length === 0 && filteredModalContacts.length === 0 && (
                <p className="text-xs text-center text-slate-500 py-6">
                  No matching people or groups found.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Call / Office Hours Request Modal */}
      {callModalMode && activeThread && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {callModalMode === 'video' ? (
                  <Video className="w-4 h-4 text-[#F5B700] shrink-0" />
                ) : (
                  <Phone className="w-4 h-4 text-[#F5B700] shrink-0" />
                )}
                <h3 className="text-sm font-bold truncate">
                  {callModalMode === 'video'
                    ? 'Request Video Consultation'
                    : 'Request Audio Call'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCallModalMode(null)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitCallRequest} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <p className="text-slate-600 dark:text-slate-300">
                Send a structured office-hours request directly to{' '}
                <strong className="text-slate-900 dark:text-white">{activeThread.name}</strong> in this chat thread.
              </p>
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Preferred Time Slot
                </label>
                <select
                  value={callSlot}
                  onChange={(e) => setCallSlot(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {CALL_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Topic / Question (optional)
                </label>
                <input
                  type="text"
                  value={callTopic}
                  onChange={(e) => setCallTopic(e.target.value)}
                  placeholder="e.g., Clarification on Physics Lab Q4"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCallModalMode(null)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] font-bold"
                >
                  Send Request in Chat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Conversation Info Modal */}
      {showThreadInfoModal && activeThread && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-sm max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold">Conversation Info</h3>
              <button
                type="button"
                onClick={() => setShowThreadInfoModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs overflow-y-auto">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-[#0B2253] text-white flex items-center justify-center text-sm font-bold shrink-0">
                  {activeThread.initials}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {activeThread.name}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 truncate">
                    {activeThread.statusText}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {activeThread.messages.length}
                  </p>
                  <p className="text-[11px] text-slate-500">Messages</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {activeThread.messages.filter((m) => Boolean(m.attachment)).length}
                  </p>
                  <p className="text-[11px] text-slate-500">Attachments</p>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleExportTranscript();
                    setShowThreadInfoModal(false);
                  }}
                  className="w-full py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Export Chat Transcript
                </button>
                <button
                  type="button"
                  onClick={() => setShowThreadInfoModal(false)}
                  className="w-full py-2 rounded-lg bg-[#0B2253] text-white font-bold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Chat Settings Modal */}
      {showChatSettingsModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-sm max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold">Chat Preferences</h3>
              <button
                type="button"
                onClick={() => setShowChatSettingsModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Show Message Read Receipts
                </span>
                <input
                  type="checkbox"
                  checked={readReceiptsEnabled}
                  onChange={(e) => setReadReceiptsEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#0B2253]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Press Enter to Send Message
                </span>
                <input
                  type="checkbox"
                  checked={enterToSend}
                  onChange={(e) => setEnterToSend(e.target.checked)}
                  className="w-4 h-4 accent-[#0B2253]"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  savePrefs({ readReceiptsEnabled, enterToSend });
                  setShowChatSettingsModal(false);
                  triggerToast('Chat preferences saved.');
                }}
                className="w-full py-2.5 rounded-lg bg-[#0B2253] text-white text-xs font-bold"
              >
                Save &amp; Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
