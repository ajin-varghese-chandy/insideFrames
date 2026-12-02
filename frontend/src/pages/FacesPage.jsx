import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ScanFace, UserPlus, Search, Upload, Trash2, Pencil, RefreshCw,
  ImageOff, Users, Sparkles, Play, AlertCircle, CheckCircle2, Clock, Eye,
} from 'lucide-react';
import { videosApi } from '../api/videos';

import Badge from '../components/common/Badge';
import Button from '../components/common/Button';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import Modal from '../components/common/Modal';
import TagEditor from '../components/common/TagEditor';
import Pagination from '../components/common/Pagination';
import MetricCard from '../components/common/MetricCard';
import PageHeader from '../components/layout/PageHeader';

import { facesApi } from '../api/faces';
import { faceImageUrl, detectionThumbnailUrl } from '../utils/thumbnails';
import { formatRelative, formatTimestamp } from '../utils/formatters';

const TABS = [
  { id: 'people', label: 'Registered people', icon: Users },
  { id: 'search', label: 'Search by photo', icon: Search },
  { id: 'appearances', label: 'Detected faces', icon: ScanFace },
];

const STATUS_META = {
  pending: { variant: 'yellow', label: 'Processing' },
  ready:   { variant: 'green',  label: 'Ready' },
  failed:  { variant: 'red',    label: 'Failed' },
};

function StatusBadge({ status }) {
  const meta = STATUS_META[status] ?? { variant: 'gray', label: status || 'Unknown' };
  return <Badge variant={meta.variant} size="sm" dot>{meta.label}</Badge>;
}

function FaceImage({ src, fallbackSrc, alt, className = '', iconSize = 28 }) {
  const [error, setError] = useState(false);
  const [usingFallback, setUsingFallback] = useState(false);

  useEffect(() => {
    setError(false);
    setUsingFallback(false);
  }, [src, fallbackSrc]);

  const effectiveSrc = usingFallback ? fallbackSrc : src;

  if (!effectiveSrc || error) {
    return (
      <div className={`flex items-center justify-center bg-gray-100 ${className}`}>
        <ImageOff size={iconSize} className="text-gray-300" />
      </div>
    );
  }

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      loading="lazy"
      className={`object-cover ${className}`}
      onError={() => {
        // A missing face crop falls back to the person crop for that track.
        if (!usingFallback && fallbackSrc && fallbackSrc !== src) {
          setUsingFallback(true);
        } else {
          setError(true);
        }
      }}
    />
  );
}

// ─── Register / edit person ───────────────────────────────────────────────────

function PersonFormModal({ isOpen, onClose, person, sample, onSaved }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState([]);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);

  const isEdit = !!person;
  const isFromSample = !!sample && !person;

  useEffect(() => {
    if (!isOpen) return;
    setName(person?.name || '');
    setNotes(person?.notes || '');
    setTags(person?.tags || []);
    setFile(null);
    setPreview(null);
    setError(null);
  }, [isOpen, person, sample]);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const mutation = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.append('name', name.trim());
      form.append('notes', notes.trim());
      if (file) form.append('image', file);

      if (isEdit) {
        if (file) {
          // Replacing the photo also re-runs enrolment.
          return facesApi.replacePhoto(person._id, form);
        }
        return facesApi.updatePerson(person._id, { name: name.trim(), notes: notes.trim(), tags });
      }
      if (isFromSample) {
        return facesApi.createPersonFromSample(sample._id, { name: name.trim(), notes: notes.trim() });
      }
      return facesApi.createPerson(form);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['faces'] });
      onSaved?.();
      onClose();
    },
    onError: (err) => {
      setError(err?.response?.data?.message || err.message || 'Could not save this person');
    },
  });

  const canSubmit = name.trim().length > 0 && (isEdit || isFromSample || !!file) && !mutation.isPending;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Edit ${person?.name}` : isFromSample ? 'Register detected face' : 'Register a person'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            onClick={() => mutation.mutate()}
            disabled={!canSubmit}
            isLoading={mutation.isPending}
          >
            {isEdit ? 'Save' : 'Register'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="person-name">
            Name
          </label>
          <input
            id="person-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Daniel Okafor"
            maxLength={120}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="person-notes">
            Notes <span className="font-normal text-gray-400">(optional)</span>
          </label>
          <textarea
            id="person-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Role, department, reference number…"
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div>
          <p className="mb-1 text-sm font-medium text-gray-700">
            {isEdit ? 'Replace photo' : isFromSample ? 'Detected face' : 'Photo'} {!isEdit && !isFromSample && <span className="text-red-500">*</span>}
          </p>
          <div className="flex items-start gap-4">
            <div className="h-28 w-28 flex-shrink-0 overflow-hidden rounded-xl border border-gray-200">
              <FaceImage
                src={preview || (isEdit ? faceImageUrl(person?.thumbnailPath) : isFromSample ? faceImageUrl(sample?.thumbnailPath) : null)}
                alt="Face preview"
                className="h-full w-full"
                iconSize={26}
              />
            </div>
            <div className="flex-1">
              {!isFromSample && (
                <>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                    <Upload size={15} />
                    {file ? 'Change photo' : 'Choose photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/bmp"
                      className="hidden"
                      onChange={(e) => setFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  {file && <p className="mt-1 truncate text-xs text-gray-500">{file.name}</p>}
                  <p className="mt-2 text-xs text-gray-400">
                    One clear, front-facing face. A passport-style photo works best.
                  </p>
                </>
              )}
              {isFromSample && (
                <p className="mt-2 text-xs text-gray-400">
                  This detected face will be enrolled as a new person.
                </p>
              )}
            </div>
          </div>
        </div>

        <div>
          <p className="mb-1 text-sm font-medium text-gray-700">Tags</p>
          <TagEditor tags={tags} onChange={setTags} />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ─── People tab ───────────────────────────────────────────────────────────────

function PersonCard({ person, onEdit, onDelete, onViewAppearances }) {
  const fileRef = useRef(null);
  const queryClient = useQueryClient();
  const [error, setError] = useState(null);

  const replaceMutation = useMutation({
    mutationFn: (file) => {
      const form = new FormData();
      form.append('name', person.name);
      form.append('image', file);
      return facesApi.replacePhoto(person._id, form);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['faces'] }),
    onError: (err) => setError(err?.response?.data?.message || 'Could not replace the photo'),
  });

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition-shadow hover:shadow-md">
      <div className="relative aspect-[4/3] w-full bg-gray-900">
        <FaceImage
          src={faceImageUrl(person.thumbnailPath)}
          alt={person.name}
          className="h-full w-full"
          iconSize={36}
        />
        <div className="absolute left-2 top-2">
          <StatusBadge status={person.status} />
        </div>
        {person.faceScore != null && person.status === 'ready' && (
          <span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white/90">
            Face {Math.round(person.faceScore * 100)}%
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3">
        <h3 className="truncate text-sm font-semibold text-gray-900" title={person.name}>
          {person.name}
        </h3>
        {person.notes && <p className="mt-0.5 line-clamp-2 text-xs text-gray-500">{person.notes}</p>}
        {person.status === 'failed' && person.error && (
          <p className="mt-1 line-clamp-2 text-xs text-red-600">{person.error}</p>
        )}
        <p className="mt-1 text-[11px] text-gray-400">Added {formatRelative(person.createdAt)}</p>

        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

        <div className="mt-auto flex flex-wrap items-center gap-1 pt-3">
          {person.status === 'ready' && (
            <button
              type="button"
              onClick={onViewAppearances}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
              title="View appearances in videos"
            >
              <Eye size={13} /> Sightings
            </button>
          )}
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100"
            title="Rename or edit notes"
          >
            <Pencil size={13} /> Edit
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={replaceMutation.isPending}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-50"
            title="Upload a different photo"
          >
            <RefreshCw size={13} /> Photo
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
            title="Delete this person"
          >
            <Trash2 size={13} />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/bmp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) replaceMutation.mutate(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </article>
  );
}

function PeopleTab({ onRegister, onViewAppearances }) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['faces', 'people'],
    queryFn: () => facesApi.listPeople(),
    refetchInterval: (q) => {
      const people = q.state.data?.people;
      return people?.some((p) => p.status === 'pending') ? 4000 : false;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => facesApi.deletePerson(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['faces'] });
      setDeleting(null);
    },
  });

  const people = useMemo(() => {
    const list = data?.people ?? [];
    const needle = query.trim().toLowerCase();
    if (!needle) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(needle) ||
        (p.notes || '').toLowerCase().includes(needle)
    );
  }, [data, query]);

  if (isLoading) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  }

  if (isError) {
    return <EmptyState icon={AlertCircle} title="Could not load people" description="Check that the API is running, then try again." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 sm:max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by name or note…"
            className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
        <Button icon={UserPlus} onClick={onRegister}>Register person</Button>
      </div>

      {people.length === 0 ? (
        <EmptyState
          icon={ScanFace}
          title={query ? 'No matching people' : 'No people registered yet'}
          description={
            query
              ? 'Try a different name or clear the filter.'
              : 'Register someone from a clear photo, then every processed video is checked against them automatically.'
          }
          action={!query && <Button icon={UserPlus} onClick={onRegister}>Register the first person</Button>}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {people.map((person) => (
            <PersonCard
              key={person._id}
              person={person}
              onEdit={() => setEditing(person)}
              onDelete={() => setDeleting(person)}
              onViewAppearances={() => onViewAppearances(person._id)}
            />
          ))}
        </div>
      )}

      <PersonFormModal
        isOpen={!!editing}
        person={editing}
        onClose={() => setEditing(null)}
      />

      <Modal
        isOpen={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete person?"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button
              variant="danger"
              isLoading={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate(deleting._id)}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          <strong>{deleting?.name}</strong> and all face samples matched to them will be
          removed. Videos and detections are not deleted.
        </p>
      </Modal>
    </div>
  );
}

// ─── Search tab ───────────────────────────────────────────────────────────────

function SearchTab() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [jobId, setJobId] = useState(null);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const searchMutation = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('image', file);
      return facesApi.search(form);
    },
    onSuccess: (data) => {
      setError(null);
      setJobId(data.job._id);
    },
    onError: (err) => {
      setError(err?.response?.data?.message || err.message || 'Could not start the search');
    },
  });

  const { data: jobData } = useQuery({
    queryKey: ['faces', 'search', jobId],
    queryFn: () => facesApi.getSearch(jobId),
    enabled: !!jobId,
    refetchInterval: (q) => {
      const status = q.state.data?.job?.status;
      return status === 'queued' || status === 'processing' ? 2000 : false;
    },
  });

  const job = jobData?.job;
  const results = job?.status === 'completed' ? job.results : null;
  const busy = job && (job.status === 'queued' || job.status === 'processing');

  const reset = useCallback(() => {
    setFile(null);
    setJobId(null);
    setError(null);
  }, []);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="h-32 w-32 flex-shrink-0 overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
            <FaceImage src={preview} alt="Search face" className="h-full w-full" iconSize={30} />
          </div>

          <div className="flex-1">
            <h3 className="text-sm font-semibold text-gray-900">Find this face in your videos</h3>
            <p className="mt-1 text-sm text-gray-500">
              Upload a photo. Every face saved from processed videos is compared against it,
              and registered people are matched by name.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                icon={Upload}
                onClick={() => inputRef.current?.click()}
                disabled={busy}
              >
                {file ? 'Change photo' : 'Choose photo'}
              </Button>
              <Button
                icon={Search}
                onClick={() => searchMutation.mutate()}
                disabled={!file || searchMutation.isPending || busy}
                isLoading={searchMutation.isPending}
              >
                Search
              </Button>
              {(file || jobId) && (
                <Button variant="ghost" size="sm" onClick={reset}>Clear</Button>
              )}
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/bmp"
                className="hidden"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setJobId(null);
                  setError(null);
                }}
              />
            </div>

            {file && !jobId && (
              <p className="mt-2 truncate text-xs text-gray-400">{file.name}</p>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {busy && (
          <div className="mt-4 rounded-lg bg-blue-50 p-3">
            <div className="flex items-center gap-2 text-sm font-medium text-blue-700">
              <Spinner size="sm" />
              {job.stage || 'Working…'}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
              <div
                className="h-full rounded-full bg-blue-500 transition-all"
                style={{ width: `${job.progress || 0}%` }}
              />
            </div>
          </div>
        )}

        {job?.status === 'failed' && (
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
            <span>{job.errorLog || 'The search failed.'}</span>
          </div>
        )}
      </div>

      {results && (
        <SearchResults results={results} />
      )}

      {!jobId && (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { icon: ScanFace, title: 'Faces are sampled automatically', body: 'Each person track in a processed video contributes its clearest face.' },
            { icon: Users, title: 'Registered people are named', body: 'Matches above the similarity threshold show the person’s name.' },
            { icon: Clock, title: 'Jump straight to the moment', body: 'Every result links to the exact timestamp in the source video.' },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-xl border border-gray-100 bg-white p-4">
              <Icon size={18} className="text-blue-500" />
              <p className="mt-2 text-sm font-medium text-gray-800">{title}</p>
              <p className="mt-1 text-xs text-gray-500">{body}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SearchResults({ results }) {
  const navigate = useNavigate();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-100 bg-white p-4">
        <div className="h-16 w-16 overflow-hidden rounded-lg border border-gray-200">
          <FaceImage src={faceImageUrl(results.queryThumbnailPath)} alt="Query face" className="h-full w-full" iconSize={20} />
        </div>
        <div className="text-sm">
          <p className="font-medium text-gray-900">
            {results.appearances?.length || 0} appearance{(results.appearances?.length || 0) === 1 ? '' : 's'} found
          </p>
          <p className="text-xs text-gray-500">
            Scanned {results.appearancesScanned ?? 0} saved faces · similarity ≥{' '}
            {Math.round((results.threshold ?? 0) * 100)}%
          </p>
        </div>
      </div>

      {results.people?.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-gray-900">Registered people</h3>
          <div className="flex flex-wrap gap-2">
            {results.people.map((match) => (
              <div
                key={match.personId}
                className="flex items-center gap-2 rounded-full border border-green-100 bg-green-50 py-1 pl-1 pr-3"
              >
                <div className="h-7 w-7 overflow-hidden rounded-full">
                  <FaceImage src={faceImageUrl(match.thumbnailPath)} alt={match.name} className="h-full w-full" iconSize={12} />
                </div>
                <span className="text-sm font-medium text-green-800">{match.name}</span>
                <span className="text-xs text-green-700">{Math.round(match.similarity * 100)}%</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {results.appearances?.length > 0 ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-gray-900">Appearances</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {results.appearances.map((appearance) => {
              const video = appearance.video || {};
              return (
                <button
                  key={appearance.sampleId}
                  type="button"
                  onClick={() =>
                    appearance.videoId &&
                    navigate(`/videos/${appearance.videoId}?t=${appearance.timestamp ?? 0}`)
                  }
                  className="group overflow-hidden rounded-xl border border-gray-100 bg-white text-left shadow-sm transition-shadow hover:shadow-md"
                >
                  <div className="relative aspect-square w-full bg-gray-900">
                    <FaceImage
                      src={faceImageUrl(appearance.thumbnailPath)}
                      alt={appearance.personName || 'Detected face'}
                      className="h-full w-full transition-transform group-hover:scale-105"
                      iconSize={26}
                    />
                    <span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white/90">
                      {Math.round(appearance.similarity * 100)}%
                    </span>
                    {appearance.personName && (
                      <span className="absolute left-2 top-2 rounded-full bg-green-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                        {appearance.personName}
                      </span>
                    )}
                  </div>
                  <div className="p-2">
                    <p className="truncate text-xs font-medium text-gray-800">
                      {video.cameraName || video.originalName || 'Video'}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-500">
                      <Play size={10} />
                      {formatTimestamp(appearance.timestamp)}
                      {video.location ? ` · ${video.location}` : ''}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <EmptyState
          icon={ScanFace}
          title="No matching faces"
          description="No saved face is similar enough to this photo. Try a clearer, front-facing image — or register the person first."
        />
      )}
    </div>
  );
}

// ─── Detected faces tab ───────────────────────────────────────────────────────

const PER_PAGE = 24;

function AppearancesTab({ personId, onPersonChange }) {
  const navigate = useNavigate();
  const [videoId, setVideoId] = useState('');
  const [matched, setMatched] = useState('all');
  const [page, setPage] = useState(1);
  const [registerSample, setRegisterSample] = useState(null);

  const { data: peopleData } = useQuery({
    queryKey: ['faces', 'people'],
    queryFn: () => facesApi.listPeople(),
  });

  const { data: videosData } = useQuery({
    queryKey: ['videos', 'facesFilter'],
    queryFn: () => videosApi.getVideos({ page: 1, limit: 100 }),
    staleTime: 60_000,
  });

  const params = useMemo(() => {
    const p = { page, limit: PER_PAGE };
    if (personId) p.personId = personId;
    if (videoId) p.videoId = videoId;
    if (matched === 'matched') p.matched = 'true';
    if (matched === 'unmatched') p.matched = 'false';
    return p;
  }, [page, personId, videoId, matched]);

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['faces', 'appearances', params],
    queryFn: () => facesApi.appearances(params),
    refetchInterval: 15_000,
    refetchOnMount: 'always',
  });

  const samples = data?.samples ?? [];
  const pagination = data?.pagination;
  const hasFilters = Boolean(personId || videoId || matched !== 'all');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter by registered person"
          value={personId}
          onChange={(e) => { onPersonChange(e.target.value); setPage(1); }}
          className="rounded-lg border border-gray-300 bg-white text-gray-900 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        >
          <option value="">All people</option>
          {(peopleData?.people ?? []).map((p) => (
            <option key={p._id} value={p._id}>{p.name}</option>
          ))}
        </select>

        <select
          aria-label="Filter by video"
          value={videoId}
          onChange={(e) => { setVideoId(e.target.value); setPage(1); }}
          className="max-w-xs rounded-lg border border-gray-300 bg-white text-gray-900 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        >
          <option value="">All videos</option>
          {(videosData?.videos ?? []).map((v) => (
            <option key={v._id} value={v._id}>{v.originalName}</option>
          ))}
        </select>

        <select
          aria-label="Filter by face match"
          value={matched}
          onChange={(e) => { setMatched(e.target.value); setPage(1); }}
          className="rounded-lg border border-gray-300 bg-white text-gray-900 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        >
          <option value="all">All faces</option>
          <option value="matched">Named only</option>
          <option value="unmatched">Unknown only</option>
        </select>
        <Button type="button" variant="secondary" icon={RefreshCw} isLoading={isFetching} onClick={() => refetch()}>
          Refresh faces
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" /></div>
      ) : isError ? (
        <EmptyState
          icon={AlertCircle}
          title="Couldn’t load detected faces"
          description={error?.response?.data?.message || 'Check that the server is running, then try again.'}
          action={<Button variant="secondary" onClick={() => refetch()}>Retry</Button>}
        />
      ) : samples.length === 0 ? (
        <EmptyState
          icon={ScanFace}
          title={hasFilters ? 'No faces match these filters' : 'No faces detected yet'}
          description={hasFilters ? 'Clear the filters to see all detected faces.' : 'Process a video or extract its faces to see detected faces here.'}
          action={hasFilters && (
            <Button variant="secondary" onClick={() => { onPersonChange(''); setVideoId(''); setMatched('all'); setPage(1); }}>
              Clear filters
            </Button>
          )}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {samples.map((sample) => {
              const video = sample.videoId || {};
              return (
                <article
                  key={sample._id}
                  className="group overflow-hidden rounded-xl border border-gray-100 bg-white text-left shadow-sm transition-shadow hover:shadow-md"
                >
                  <button
                    type="button"
                    aria-label="Open face in video"
                    disabled={!sample.videoId?._id}
                    onClick={() => navigate(`/videos/${sample.videoId._id}?t=${sample.timestamp ?? 0}`)}
                    className="relative block aspect-square w-full bg-gray-900"
                  >
                    <FaceImage
                      src={faceImageUrl(sample.thumbnailPath)}
                      fallbackSrc={detectionThumbnailUrl(sample.fallbackThumbnailPath)}
                      alt={sample.personName || 'Detected face'}
                      className="h-full w-full transition-transform group-hover:scale-105"
                      iconSize={24}
                    />
                    {sample.personName ? (
                      <span className="absolute left-2 top-2 max-w-[85%] truncate rounded-full bg-green-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                        {sample.personName}
                      </span>
                    ) : (
                      <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white/90">
                        Unknown
                      </span>
                    )}
                  </button>
                  <div className="p-2">
                    <p className="truncate text-xs font-medium text-gray-800">
                      {video.cameraName || video.originalName || 'Video'}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1 text-[11px] text-gray-500">
                        <Play size={10} />
                        {formatTimestamp(sample.timestamp)}
                      </p>
                      {!sample.personId ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRegisterSample(sample);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-blue-600 hover:bg-blue-50"
                          title="Register this face as a person"
                        >
                          <UserPlus size={11} /> Register
                        </button>
                      ) : sample.similarity != null ? (
                        <span className="text-[10px] font-medium text-green-700">
                          {Math.round(sample.similarity * 100)}% match
                        </span>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {pagination && pagination.pages > 1 && (
            <Pagination
              page={pagination.page}
              totalPages={pagination.pages}
              onPageChange={setPage}
            />
          )}
        </>
      )}

      <PersonFormModal
        isOpen={!!registerSample}
        sample={registerSample}
        onClose={() => setRegisterSample(null)}
        onSaved={() => setRegisterSample(null)}
      />
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function FacesPage() {
  const [tab, setTab] = useState('people');
  const [selectedPersonId, setSelectedPersonId] = useState('');
  const [registerOpen, setRegisterOpen] = useState(false);

  const { data: stats } = useQuery({
    queryKey: ['faces', 'stats'],
    queryFn: () => facesApi.stats(),
    refetchInterval: 15_000,
  });

  const openPersonAppearances = (id) => {
    setSelectedPersonId(id);
    setTab('appearances');
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Faces" description="Register people and review face matches in processed videos.">
        <Button icon={UserPlus} onClick={() => setRegisterOpen(true)}>
          Register person
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard icon={Users} label="Registered people" value={stats?.people} />
        <MetricCard icon={CheckCircle2} label="Ready to match" value={stats?.ready} iconClass="bg-green-50 text-green-700" />
        <MetricCard icon={Clock} label="Processing" value={stats?.pending} iconClass="bg-yellow-50 text-yellow-700" />
        <MetricCard icon={Sparkles} label="Faces in videos" value={stats?.samples} />
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-lg border border-gray-200 bg-white p-1.5 shadow-sm">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            className={`flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              tab === id
                ? 'bg-blue-50 text-blue-800'
                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'people' && <PeopleTab onRegister={() => setRegisterOpen(true)} onViewAppearances={openPersonAppearances} />}
      {tab === 'search' && <SearchTab />}
      {tab === 'appearances' && <AppearancesTab personId={selectedPersonId} onPersonChange={setSelectedPersonId} />}

      <PersonFormModal isOpen={registerOpen} onClose={() => setRegisterOpen(false)} />
    </div>
  );
}
