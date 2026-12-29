'use client';

import { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Tablet,
  Scale,
  Search,
  Bookmark,
  X,
  CheckCircle2,
  Download,
  RotateCcw,
} from 'lucide-react';
import type {
  StudentBorrowedBook,
  StudentLibraryBook,
  StudentPortalBundle,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface LibraryTabProps {
  bundle: StudentPortalBundle;
  onDownloadDocument: (title: string, body: string) => void;
}

type LibrarySubTab = 'catalog' | 'borrowed' | 'past_papers' | 'ebooks' | 'history';

const COVER_BG: Record<StudentLibraryBook['coverPalette'], string> = {
  navy: 'from-[#0B2253] to-[#1D4ED8]',
  teal: 'from-sky-700 to-cyan-600',
  emerald: 'from-emerald-700 to-teal-600',
  crimson: 'from-rose-800 to-red-600',
  amber: 'from-amber-700 to-orange-600',
  slate: 'from-slate-800 to-slate-600',
};

export function LibraryTab({ bundle, onDownloadDocument }: LibraryTabProps) {
  const [books, setBooks] = useState<StudentLibraryBook[]>(bundle.libraryBooks);
  const [borrowed, setBorrowed] = useState<StudentBorrowedBook[]>(bundle.borrowedBooks);
  const [readingListIds, setReadingListIds] = useState<string[]>(['lib-1', 'lib-3']);
  const [activeSubTab, setActiveSubTab] = useState<LibrarySubTab>('catalog');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [infoBook, setInfoBook] = useState<StudentLibraryBook | null>(null);
  const [showReserveModal, setShowReserveModal] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const categories = useMemo(
    () => Array.from(new Set(books.map((b) => b.category))),
    [books],
  );

  const dueSummaryText = useMemo(() => {
    if (borrowed.length === 0) return 'No active book loans';
    const dates = borrowed
      .slice(0, 3)
      .map((b) => b.dueDate.replace(/^Due:\s*/i, '').replace(/,\s*\d{4}$/, ''));
    return `Due: ${dates.join(', ')}`;
  }, [borrowed]);

  const visibleBooks = useMemo(() => {
    let base = books;
    if (activeSubTab === 'past_papers') {
      base = books.filter((b) => b.category === 'Exam Prep');
    } else if (activeSubTab === 'ebooks') {
      base = books.filter((b) => b.availability === 'E-Book PDF');
    } else if (activeSubTab === 'history') {
      base = books.filter((b) => readingListIds.includes(b.id));
    }

    return base.filter((b) => {
      if (categoryFilter !== 'all' && b.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          b.title.toLowerCase().includes(q) ||
          b.author.toLowerCase().includes(q) ||
          b.isbn.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [books, activeSubTab, categoryFilter, searchQuery, readingListIds]);

  function handleBorrowOrReserve(book: StudentLibraryBook) {
    if (book.availability === 'Available') {
      setBooks((prev) =>
        prev.map((b) =>
          b.id === book.id
            ? { ...b, availability: 'Borrowed', shelfOrType: 'Due Jan 12, 2027', dueDate: 'Jan 12, 2027' }
            : b,
        ),
      );
      setBorrowed((prev) => [
        {
          id: `bb-${Date.now()}`,
          title: book.title,
          dueDate: 'Due: Jan 12, 2027',
          status: 'Active',
          coverPalette: 'navy',
        },
        ...prev,
      ]);
      showToast(`Borrowed "${book.title}" — due Jan 12, 2027.`);
    } else if (book.availability === 'Borrowed') {
      setBooks((prev) =>
        prev.map((b) => (b.id === book.id ? { ...b, availability: 'Reserved' } : b)),
      );
      showToast(`Hold placed on "${book.title}". You will be notified when returned.`);
    } else {
      onDownloadDocument(
        book.title,
        `Author: ${book.author}\nISBN: ${book.isbn}\n\n${book.description}`,
      );
    }
  }

  function handleRenewBook(item: StudentBorrowedBook) {
    setBorrowed((prev) =>
      prev.map((b) =>
        b.id === item.id ? { ...b, dueDate: 'Due: Jan 18, 2027', status: 'Active' } : b,
      ),
    );
    showToast(`Loan renewed for "${item.title}" until Jan 18, 2027.`);
  }

  const hasActiveFilters = categoryFilter !== 'all' || searchQuery.trim().length > 0;

  return (
    <div className="space-y-5 sm:space-y-6">
      {toastMsg && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 px-4 py-2.5 rounded-xl bg-[#0B2253] text-white text-xs font-semibold shadow-xl flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 text-[#F5B700] shrink-0" />
          <span className="min-w-0">{toastMsg}</span>
        </div>
      )}

      {/* Breadcrumb */}
      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
        <span>Student Portal</span>
        <span>/</span>
        <span className="font-semibold text-slate-800 dark:text-slate-200">
          School Library
        </span>
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            School Library
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Browse textbooks, digital e-books, past exam papers, and manage your borrowed items
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2.5 w-full sm:w-auto shrink-0 no-print">
          <button
            type="button"
            onClick={() => setShowReserveModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold whitespace-nowrap transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            Reserve a Book
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('history')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap transition-colors"
          >
            <Bookmark className="w-3.5 h-3.5 shrink-0" />
            Reading List
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards (2 columns on mobile & tablet, 4 on desktop) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 shadow-2xs min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
            <span className="truncate">Currently Borrowed</span>
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-2 tabular-nums truncate">
            {borrowed.length} {borrowed.length === 1 ? 'Book' : 'Books'}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 sm:truncate">
            {dueSummaryText}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 shadow-2xs min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <CalendarClock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
            <span className="truncate">Due This Week</span>
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-2 tabular-nums truncate">
            {bundle.kpis.booksDueThisWeek}{' '}
            {bundle.kpis.booksDueThisWeek === 1 ? 'Book' : 'Books'}
          </p>
          <p className="text-[11px] sm:text-xs text-amber-700 dark:text-amber-400 mt-1 font-medium truncate">
            {borrowed[0]?.title ?? 'All returns on track'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 shadow-2xs min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <Tablet className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
            <span className="truncate">E-Books Read</span>
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-2 tabular-nums truncate">
            {bundle.kpis.ebooksReadCount} Resources
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            Read online or PDF
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Scale className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
              <span className="truncate">Library Fines</span>
            </span>
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 shrink-0">
              Clear
            </span>
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-2 tabular-nums truncate">
            {bundle.school.currencyCode} 0.00
          </p>
          <p className="text-[11px] sm:text-xs text-emerald-700 dark:text-emerald-400 mt-1 font-medium truncate">
            No outstanding penalties
          </p>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-none -mx-1 px-1 text-xs font-semibold">
        {[
          { id: 'catalog', label: 'Browse Catalog' },
          { id: 'borrowed', label: `Borrowed (${borrowed.length})` },
          { id: 'past_papers', label: 'Past Exam Papers' },
          { id: 'ebooks', label: 'Digital E-Books' },
          { id: 'history', label: 'Reading List' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSubTab(tab.id as LibrarySubTab)}
            className={cn(
              'pb-3 border-b-2 transition-colors whitespace-nowrap shrink-0',
              activeSubTab === tab.id
                ? 'border-[#F5B700] text-slate-900 dark:text-white font-bold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      {activeSubTab !== 'borrowed' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full sm:w-auto h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">Category: All Subjects</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setSearchQuery('');
                }}
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                title="Reset filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, author, or ISBN..."
              className="w-full h-9 pl-8 pr-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main 2-Column Content (stacked on mobile & tablet, split on xl desktop) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Left: Book Catalog Grid */}
        <section className="xl:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {activeSubTab === 'borrowed'
                ? 'My Currently Borrowed Books'
                : activeSubTab === 'history'
                ? 'Saved Reading List & History'
                : activeSubTab === 'past_papers'
                ? 'Past Exam Papers'
                : activeSubTab === 'ebooks'
                ? 'Digital E-Books'
                : 'Featured Books & Study Resources'}
            </h2>
            {activeSubTab !== 'borrowed' && (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {visibleBooks.length} {visibleBooks.length === 1 ? 'item' : 'items'}
              </span>
            )}
          </div>

          {activeSubTab === 'borrowed' ? (
            borrowed.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  No books currently borrowed
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Browse the catalog to borrow or reserve a textbook.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {borrowed.map((b) => (
                  <div
                    key={b.id}
                    className="p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          'w-9 h-12 rounded-md bg-gradient-to-br shrink-0 shadow-xs',
                          COVER_BG[b.coverPalette] ?? COVER_BG.navy,
                        )}
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white leading-snug">
                          {b.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {b.dueDate}
                          </span>
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                            {b.status}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRenewBook(b)}
                      className="w-full sm:w-auto px-3.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
                    >
                      Renew Loan
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : visibleBooks.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <Search className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                No matching books or resources found
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Try adjusting your search query or switching categories.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('all');
                    setSearchQuery('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B2253] text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-3.5 sm:gap-4">
              {visibleBooks.map((book) => (
                <div
                  key={book.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-col justify-between bg-slate-50/40 dark:bg-slate-800/30 min-w-0"
                >
                  <div>
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          'w-13 h-19 sm:w-14 sm:h-20 rounded-md bg-gradient-to-br text-white p-1.5 flex flex-col justify-between shrink-0 shadow-xs',
                          COVER_BG[book.coverPalette],
                        )}
                      >
                        <span className="text-[8px] font-bold uppercase tracking-wider opacity-85 line-clamp-2">
                          {book.category}
                        </span>
                        <span className="text-[9px] font-extrabold leading-tight line-clamp-2">
                          {book.title.split(' ').slice(0, 3).join(' ')}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-xs font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                          {book.title}
                        </h3>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 truncate">
                          {book.author}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                          {book.formatLabel}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold shrink-0',
                          book.availability === 'Available'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : book.availability === 'E-Book PDF'
                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                            : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
                        )}
                      >
                        {book.availability}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 truncate text-right">
                        {book.shelfOrType}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleBorrowOrReserve(book)}
                      className="py-2 sm:py-1.5 px-2.5 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      {book.availability === 'Available'
                        ? 'Borrow'
                        : book.availability === 'E-Book PDF'
                        ? 'Read Online'
                        : book.availability === 'Reserved'
                        ? 'Reserved'
                        : 'Reserve'}
                    </button>
                    {book.availability === 'E-Book PDF' ? (
                      <button
                        type="button"
                        onClick={() =>
                          onDownloadDocument(
                            book.title,
                            `Author: ${book.author}\nISBN: ${book.isbn}\n\n${book.description}`,
                          )
                        }
                        className="py-2 sm:py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        Download
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setInfoBook(book)}
                        className="py-2 sm:py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        View Info
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right Sidebar: Borrowed Books + Opening Hours (2-col side-by-side on tablets) */}
        <aside className="xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 sm:gap-6">
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                My Borrowed Books ({borrowed.length})
              </h2>
              <button
                type="button"
                onClick={() => setActiveSubTab('history')}
                className="text-xs font-semibold text-[#0B2253] dark:text-amber-400 hover:underline whitespace-nowrap shrink-0"
              >
                Reading List
              </button>
            </div>

            {borrowed.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                You have no active book loans right now.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {borrowed.map((b) => (
                  <div key={b.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {b.title}
                      </p>
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5 tabular-nums">
                        {b.dueDate}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRenewBook(b)}
                      className="px-2.5 py-1.5 sm:py-1 rounded-md border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      Renew
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-2.5 text-xs min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Library Opening Hours &amp; Rules
            </h2>
            <p className="text-slate-600 dark:text-slate-300">Mon – Fri: 8:00 AM – 4:30 PM</p>
            <p className="text-slate-600 dark:text-slate-300">Max 4 books per student</p>
            <p className="text-slate-600 dark:text-slate-300">Loan period: 14 days</p>
            <p className="text-slate-600 dark:text-slate-300">Digital Resources: 24/7 online access</p>
            <p className="text-slate-600 dark:text-slate-300">
              Late returns incur {bundle.school.currencyCode} 5,000 per day fine
            </p>
          </section>
        </aside>
      </div>

      {/* Book Info Modal */}
      {infoBook && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#0B2253] text-white flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase text-[#F5B700]">
                  {infoBook.category}
                </p>
                <h3 className="text-sm font-extrabold mt-0.5 leading-snug">
                  {infoBook.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInfoBook(null)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close book info"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-3 text-xs overflow-y-auto">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {infoBook.description}
              </p>
              <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                <p className="text-slate-500">
                  Author:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {infoBook.author}
                  </strong>
                </p>
                <p className="text-slate-500 tabular-nums">
                  ISBN:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {infoBook.isbn}
                  </strong>
                </p>
                <p className="text-slate-500">
                  Location:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {infoBook.shelfOrType}
                  </strong>
                </p>
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!readingListIds.includes(infoBook.id)) {
                      setReadingListIds((prev) => [...prev, infoBook.id]);
                    }
                    showToast(`Saved "${infoBook.title}" to My Reading List.`);
                    setInfoBook(null);
                  }}
                  className="w-full sm:w-auto px-3.5 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Save to Reading List
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleBorrowOrReserve(infoBook);
                    setInfoBook(null);
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] font-bold"
                >
                  {infoBook.availability === 'Available' ? 'Borrow Book' : 'Download PDF'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reserve Book Quick Modal */}
      {showReserveModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold truncate">Reserve a Library Textbook</h3>
              <button
                type="button"
                onClick={() => setShowReserveModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close reserve modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-2.5 text-xs overflow-y-auto">
              {books.map((book) => (
                <div
                  key={book.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white truncate">
                      {book.title}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {book.author} · {book.availability}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleBorrowOrReserve(book);
                      setShowReserveModal(false);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] font-bold shrink-0 whitespace-nowrap"
                  >
                    <Download className="w-3 h-3" />
                    Select
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
