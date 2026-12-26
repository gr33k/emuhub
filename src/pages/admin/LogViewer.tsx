import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { FileText, RefreshCw, Trash2, Download, Filter } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface LogEntry {
  timestamp: string;
  level: string;
  category: string;
  message: string;
  meta?: Record<string, unknown>;
}

interface LogFile {
  name: string;
  date: string;
  size: number;
  entries: number | null;
}

const LEVEL_COLORS: Record<string, string> = {
  error: 'text-destructive',
  warn: 'text-yellow-500',
  info: 'text-muted-foreground',
};

const LEVEL_BADGE: Record<string, string> = {
  error: 'bg-destructive/20 text-destructive border-destructive/30',
  warn: 'bg-yellow-500/20 text-yellow-500 border-yellow-500/30',
  info: 'bg-muted text-muted-foreground border-border',
};

export default function LogViewer() {
  const [files, setFiles] = useState<LogFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterLevel, setFilterLevel] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const intervalRef = useRef<number | null>(null);

  const fetchFiles = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/logs`);
      const data = await res.json();
      setFiles(data.files || []);
      if (data.files?.length > 0) {
        setSelectedFile((current) => current || data.files[0].name);
      }
    } catch {
      setFiles([]);
    }
  }, []);

  const fetchEntries = useCallback(async (fileName?: string) => {
    const target = fileName || selectedFile;
    if (!target) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ file: target, limit: '750' });
      if (filterLevel !== 'all') params.set('level', filterLevel);
      if (filterCategory !== 'all') params.set('category', filterCategory);
      const res = await fetch(`${API_BASE}/api/admin/logs/entries?${params}`);
      const data = await res.json();
      setEntries(data.entries || []);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [selectedFile, filterLevel, filterCategory]);

  const clearLogs = useCallback(async () => {
    if (!selectedFile) return;
    if (!confirm(`Delete log file ${selectedFile}?`)) return;
    try {
      await fetch(`${API_BASE}/api/admin/logs/${encodeURIComponent(selectedFile)}`, { method: 'DELETE' });
      setEntries([]);
      setSelectedFile('');
      fetchFiles();
    } catch {
      setEntries([]);
    }
  }, [selectedFile, fetchFiles]);

  const downloadLog = useCallback(() => {
    if (!selectedFile) return;
    window.open(`${API_BASE}/api/admin/logs/download/${encodeURIComponent(selectedFile)}`, '_blank');
  }, [selectedFile]);

  useEffect(() => { fetchFiles(); }, [fetchFiles]);

  useEffect(() => {
    if (selectedFile) fetchEntries(selectedFile);
  }, [selectedFile, filterLevel, filterCategory, fetchEntries]);

  useEffect(() => {
    if (autoRefresh) {
      intervalRef.current = window.setInterval(() => fetchEntries(), 5000);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [autoRefresh, fetchEntries]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [entries.length]);

  const categories = [...new Set(entries.map(e => e.category))].sort();

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <FileText className="w-6 h-6 text-primary" />
          System Logs
        </h1>
        <p className="text-muted-foreground mt-1">
          Server activity logs with {LOG_RETENTION_DAYS}-day auto-rotation. Logs rotate daily and are automatically cleaned up.
        </p>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <Select value={selectedFile} onValueChange={setSelectedFile}>
          <SelectTrigger className="w-[220px]">
            <SelectValue placeholder="Select log file" />
          </SelectTrigger>
          <SelectContent>
            {files.map(f => (
              <SelectItem key={f.name} value={f.name}>
                {f.date} ({formatSize(f.size)})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={filterLevel} onValueChange={setFilterLevel}>
          <SelectTrigger className="w-[130px]">
            <Filter className="w-3.5 h-3.5 mr-1.5" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Levels</SelectItem>
            <SelectItem value="error">Errors</SelectItem>
            <SelectItem value="warn">Warnings</SelectItem>
            <SelectItem value="info">Info</SelectItem>
          </SelectContent>
        </Select>

        {categories.length > 1 && (
          <Select value={filterCategory} onValueChange={setFilterCategory}>
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {categories.map(c => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <div className="flex items-center gap-2 ml-auto">
          <Button
            variant={autoRefresh ? 'default' : 'outline'}
            size="sm"
            onClick={() => setAutoRefresh(!autoRefresh)}
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${autoRefresh ? 'animate-spin' : ''}`} />
            {autoRefresh ? 'Auto' : 'Live'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => fetchEntries()} disabled={loading}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={downloadLog} disabled={!selectedFile}>
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Download
          </Button>
          <Button variant="outline" size="sm" onClick={clearLogs} disabled={!selectedFile} className="text-destructive hover:text-destructive">
            <Trash2 className="w-3.5 h-3.5 mr-1.5" />
            Delete
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="flex items-center gap-4 text-sm text-muted-foreground">
        <span>{entries.length} recent entries</span>
        <span>{entries.filter(e => e.level === 'error').length} errors</span>
        <span>{entries.filter(e => e.level === 'warn').length} warnings</span>
        <span>{files.length} log files</span>
      </div>

      {/* Log entries */}
      <div className="rounded-lg border border-border overflow-hidden bg-muted/10">
        <div
          ref={scrollRef}
          className="max-h-[calc(100vh-320px)] overflow-y-auto font-mono text-xs select-text p-4 space-y-0.5"
        >
          {entries.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">
              {loading ? 'Loading…' : selectedFile ? 'No log entries match the current filters.' : 'Select a log file to view entries.'}
            </p>
          ) : (
            entries.map((entry, i) => (
              <div key={`${entry.timestamp}-${i}`} className="flex items-start gap-2 py-0.5 hover:bg-muted/20 px-1 rounded">
                <span className="text-muted-foreground/60 shrink-0 w-[88px] whitespace-nowrap">
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
                <Badge
                  variant="outline"
                  className={`text-[10px] px-1.5 py-0 shrink-0 ${LEVEL_BADGE[entry.level] || ''}`}
                >
                  {entry.level.toUpperCase()}
                </Badge>
                <span className="text-primary/70 shrink-0 w-[90px] truncate">{entry.category}</span>
                <span className={LEVEL_COLORS[entry.level] || 'text-foreground'}>{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

const LOG_RETENTION_DAYS = 7;
