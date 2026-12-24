'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { Layers, Plus, Percent, Edit3, Trash2, X, Loader2, AlertTriangle } from 'lucide-react';
import {
  getExamCategories,
  createExamCategory,
  updateExamCategory,
  deleteExamCategory
} from '@/app/actions/examinations';

interface ExamCategory {
  id: string;
  name: string;
  weight: number;
  max_score: number;
  pass_score: number;
  type: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

const categoryTypes = ['Quizzes & Assignments', 'Hands-on Lab tests', 'Written examinations', 'Projects', 'Peer Assessment', 'Other'];

export default function AssessmentCategoriesPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [categories, setCategories] = useState<ExamCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [newCategory, setNewCategory] = useState({
    name: '',
    weight: 0,
    max_score: 100,
    pass_score: 50,
    type: 'Written examinations',
    description: ''
  });

  const fetchCategories = useCallback(async () => {
    if (!tenant) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const result = await getExamCategories(tenant);
    if (result.success) {
      setCategories(result.data);
    } else {
      setError(result.error || 'Failed to load categories');
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCategories();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchCategories]);

  const handleCreate = async () => {
    if (!newCategory.name.trim()) return;

    const result = await createExamCategory(tenant, {
      name: newCategory.name,
      weight: newCategory.weight,
      max_score: newCategory.max_score,
      pass_score: newCategory.pass_score,
      type: newCategory.type,
      description: newCategory.description || null
    });

    if (result.success) {
      setNewCategory({ name: '', weight: 0, max_score: 100, pass_score: 50, type: 'Written examinations', description: '' });
      setIsAdding(false);
      fetchCategories();
    } else {
      setError(result.error || 'Failed to create category');
    }
  };

  const handleUpdate = async (id: string, updates: Partial<ExamCategory>) => {
    const result = await updateExamCategory(tenant, id, updates);
    if (result.success) {
      setEditingId(null);
      fetchCategories();
    } else {
      setError(result.error || 'Failed to update category');
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteId) return;
    const result = await deleteExamCategory(tenant, pendingDeleteId);
    if (result.success) {
      setPendingDeleteId(null);
      fetchCategories();
    } else {
      setError(result.error || 'Failed to delete category');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-[1600px] animate-fade-in">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-400 text-sm flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {error}</p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Assessment Categories</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">Configure contribution percentages, passing requirements, and maximum score limits for final grades calculation.</p>
        </div>
        <button
          onClick={() => setIsAdding(true)}
          className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" /> Add Category
        </button>
      </div>

      {/* Add Category Form */}
      {isAdding && (
        <div className="glass-card p-5 border border-[hsl(var(--accent))]/30">
          <h3 className="text-lg font-semibold text-[hsl(var(--text-primary))] mb-4 flex items-center gap-2">
            <Plus className="w-4 h-4 text-[hsl(var(--accent))]" /> Add New Category
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Category Name *</label>
              <input
                type="text"
                value={newCategory.name}
                onChange={e => setNewCategory({...newCategory, name: e.target.value})}
                placeholder="e.g., Continuous Assessment"
                className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Weight (%)</label>
              <input
                type="number"
                value={newCategory.weight}
                onChange={e => setNewCategory({...newCategory, weight: parseFloat(e.target.value) || 0})}
                min="0"
                max="100"
                className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Max Score</label>
              <input
                type="number"
                value={newCategory.max_score}
                onChange={e => setNewCategory({...newCategory, max_score: parseFloat(e.target.value) || 100})}
                min="0"
                className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Pass Score</label>
              <input
                type="number"
                value={newCategory.pass_score}
                onChange={e => setNewCategory({...newCategory, pass_score: parseFloat(e.target.value) || 50})}
                min="0"
                className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Type</label>
              <select
                value={newCategory.type}
                onChange={e => setNewCategory({...newCategory, type: e.target.value})}
                className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              >
                {categoryTypes.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Description</label>
              <input
                type="text"
                value={newCategory.description}
                onChange={e => setNewCategory({...newCategory, description: e.target.value})}
                placeholder="Optional description"
                className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
          </div>
          <div className="flex gap-2 pt-4">
            <button
              onClick={() => setIsAdding(false)}
              className="px-4 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] text-sm font-semibold hover:bg-[hsl(var(--bg-tertiary)/0.8)] transition-all"
            >
              Cancel
            </button>
            <button
              onClick={handleCreate}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              Create
            </button>
          </div>
        </div>
      )}

      {categories.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <Layers className="w-12 h-12 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="mt-4 text-[hsl(var(--text-secondary))]">No categories configured. Add your first category to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map(cat => (
            <div key={cat.id} className="glass-card p-5 space-y-4 hover:scale-[1.01] transition-transform">
              <div className="flex items-start justify-between pb-3 border-b border-[hsl(var(--border))]">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[hsl(var(--accent))]" />
                  {editingId === cat.id ? (
                    <input
                      type="text"
                      value={cat.name}
                      onChange={e => handleUpdate(cat.id, { name: e.target.value })}
                      className="text-sm font-bold text-[hsl(var(--text-primary))] bg-transparent border-b border-[hsl(var(--accent))] focus:outline-none"
                    />
                  ) : (
                    <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">{cat.name}</h3>
                  )}
                </div>
                <div className="flex gap-1">
                  {editingId === cat.id ? (
                    <button
                      onClick={() => setEditingId(null)}
                      className="p-1 rounded text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      onClick={() => setEditingId(cat.id)}
                      className="p-1 rounded text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Weight</span>
                  <p className="font-bold text-[hsl(var(--text-primary))] mt-1 flex items-center justify-center">
                    <Percent className="w-3 h-3 text-[hsl(var(--text-tertiary))] mr-1" />
                    {editingId === cat.id ? (
                      <input
                        type="number"
                        value={cat.weight}
                        onChange={e => handleUpdate(cat.id, { weight: parseFloat(e.target.value) || 0 })}
                        className="w-12 text-center text-sm font-bold text-[hsl(var(--text-primary))] bg-transparent border-b border-[hsl(var(--accent))] focus:outline-none"
                      />
                    ) : (
                      cat.weight
                    )}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Max Score</span>
                  <p className="font-bold text-[hsl(var(--text-primary))] mt-1">
                    {editingId === cat.id ? (
                      <input
                        type="number"
                        value={cat.max_score}
                        onChange={e => handleUpdate(cat.id, { max_score: parseFloat(e.target.value) || 100 })}
                        className="w-12 text-center text-sm font-bold text-[hsl(var(--text-primary))] bg-transparent border-b border-[hsl(var(--accent))] focus:outline-none"
                      />
                    ) : (
                      `${cat.max_score} pts`
                    )}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Passing Score</span>
                  <p className="font-bold text-emerald-400 mt-1">
                    {editingId === cat.id ? (
                      <input
                        type="number"
                        value={cat.pass_score}
                        onChange={e => handleUpdate(cat.id, { pass_score: parseFloat(e.target.value) || 50 })}
                        className="w-12 text-center text-sm font-bold text-emerald-400 bg-transparent border-b border-[hsl(var(--accent))] focus:outline-none"
                      />
                    ) : (
                      `${cat.pass_score} pts`
                    )}
                  </p>
                </div>
              </div>

              {editingId !== cat.id && (
                <>
                  <p className="text-xs text-[hsl(var(--text-secondary))] pt-2 border-t border-[hsl(var(--border)/0.5)]">
                    Category Type: <span className="font-semibold text-[hsl(var(--text-primary))]">{cat.type}</span>
                  </p>
                  <div className="flex gap-2 justify-end">
                    <button
                      onClick={() => setPendingDeleteId(cat.id)}
                      className="px-3 py-1 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500 hover:text-white text-xs font-semibold transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5 inline mr-1" /> Delete
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {pendingDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-2xl space-y-4">
            <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">Delete Assessment Category?</h2>
            <p className="text-sm text-[hsl(var(--text-secondary))]">
              This will permanently remove the selected assessment category.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPendingDeleteId(null)}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}