import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiGet, apiPost, apiPut } from '../utils/api';

const PROFILE_KEYS = [
  { value: 'kids_consult', label: '子供向け学習相談' },
  { value: 'itpassport_term', label: 'ITパスポート用語・学習支援' },
  { value: 'tech_basic_consult', label: '基本的な技術学習相談' },
];

const PROFILE_LABELS = Object.fromEntries(PROFILE_KEYS.map((item) => [item.value, item.label]));

const inputClassName =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100';

const asList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const asObject = (payload) => {
  if (payload?.data && !Array.isArray(payload.data)) return payload.data;
  if (payload && !Array.isArray(payload) && typeof payload === 'object' && !('success' in payload)) {
    return payload;
  }
  return payload?.data || null;
};

const formatDateTime = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const hasJapanese = (value) => /[\u3040-\u30ff\u4e00-\u9faf]/.test(value || '');

// UTF-8 を Windows-1252 として読んでしまったときの逆変換マップ
const WIN1252_REVERSE = new Map([
  [0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84], [0x2026, 0x85],
  [0x2020, 0x86], [0x2021, 0x87], [0x02C6, 0x88], [0x2030, 0x89], [0x0160, 0x8A],
  [0x2039, 0x8B], [0x0152, 0x8C], [0x017D, 0x8E], [0x2018, 0x91], [0x2019, 0x92],
  [0x201C, 0x93], [0x201D, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02DC, 0x98], [0x2122, 0x99], [0x0161, 0x9A], [0x203A, 0x9B], [0x0153, 0x9C],
  [0x017E, 0x9E], [0x0178, 0x9F],
]);

// マイグレーション投入時に UTF-8 が誤charsetで保存された文字列を復元する
const repairUtf8Mojibake = (value) => {
  if (!value || typeof value !== 'string') return value;
  if (hasJapanese(value) && !/[ÃÂãäåæçèé]/.test(value)) {
    return value;
  }
  try {
    const bytes = [];
    for (const ch of value) {
      const code = ch.codePointAt(0);
      if (WIN1252_REVERSE.has(code)) {
        bytes.push(WIN1252_REVERSE.get(code));
      } else if (code <= 0xff) {
        bytes.push(code);
      } else {
        return value;
      }
    }
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(Uint8Array.from(bytes));
    if (hasJapanese(decoded)) {
      return decoded;
    }
  } catch (_) {
    // ignore
  }
  return value;
};

const normalizeProfile = (profile, fallbackKey = '') => {
  const profileKey = profile?.profileKey || profile?.profile_key || fallbackKey;
  const repairedDisplayName = repairUtf8Mojibake(profile?.displayName || profile?.display_name || '');
  return {
    ...profile,
    profileKey,
    displayName: repairedDisplayName || PROFILE_LABELS[profileKey] || profileKey,
    systemPrompt: repairUtf8Mojibake(profile?.systemPrompt || profile?.system_prompt || '') || '',
    syllabusText: repairUtf8Mojibake(profile?.syllabusText || profile?.syllabus_text || '') || '',
    syllabusFileName: repairUtf8Mojibake(profile?.syllabusFileName || profile?.syllabus_file_name || '') || '',
  };
};

const emptySiteForm = () => ({
  name: '',
  slug: '',
  publicUrl: '',
  allowedOriginsText: '',
  allowedSources: ['kids_consult'],
  enabled: true,
  rateLimitPerMinute: 30,
  rateLimitPerDay: 1000,
});

const siteToForm = (site) => ({
  name: site?.name || '',
  slug: site?.slug || '',
  publicUrl: site?.publicUrl || '',
  allowedOriginsText: Array.isArray(site?.allowedOrigins) ? site.allowedOrigins.join('\n') : '',
  allowedSources: Array.isArray(site?.allowedSources) && site.allowedSources.length > 0
    ? site.allowedSources
    : ['kids_consult'],
  enabled: site?.enabled !== false,
  rateLimitPerMinute: site?.rateLimitPerMinute ?? 30,
  rateLimitPerDay: site?.rateLimitPerDay ?? 1000,
});

const parseOrigins = (text) => (
  String(text || '')
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean)
);

const buildSitePayload = (form, { includeSlug = false } = {}) => {
  const payload = {
    name: form.name.trim(),
    publicUrl: form.publicUrl.trim(),
    allowedOrigins: parseOrigins(form.allowedOriginsText),
    allowedSources: form.allowedSources,
    enabled: Boolean(form.enabled),
    rateLimitPerMinute: Number(form.rateLimitPerMinute),
    rateLimitPerDay: Number(form.rateLimitPerDay),
  };
  if (includeSlug) {
    payload.slug = form.slug.trim();
  }
  return payload;
};

const SiteKeyBanner = ({ siteKey, onClear }) => {
  if (!siteKey) return null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-semibold text-amber-900">サイトキー（この画面でのみ表示）</h4>
          <p className="mt-1 text-sm text-amber-800">
            平文キーは再表示できません。配布先へ控えてから閉じてください。
          </p>
          <code className="mt-3 block break-all rounded-lg bg-white px-3 py-2 font-mono text-sm text-gray-900">
            {siteKey}
          </code>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(siteKey);
                alert('サイトキーをコピーしました。');
              } catch (error) {
                alert('コピーに失敗しました。手動で選択してコピーしてください。');
              }
            }}
            className="rounded-lg bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700"
          >
            コピー
          </button>
          <button
            type="button"
            onClick={onClear}
            className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};

const SourceCheckboxes = ({ values, onChange }) => (
  <div className="space-y-2">
    {PROFILE_KEYS.map((item) => {
      const checked = values.includes(item.value);
      return (
        <label key={item.value} className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={checked}
            onChange={() => {
              if (checked) {
                onChange(values.filter((value) => value !== item.value));
              } else {
                onChange([...values, item.value]);
              }
            }}
            className="h-4 w-4 rounded border-gray-300 text-indigo-600"
          />
          <span>{item.label}</span>
          <span className="font-mono text-xs text-gray-400">{item.value}</span>
        </label>
      );
    })}
  </div>
);

const SitesPanel = () => {
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('list'); // list | create | edit
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(emptySiteForm);
  const [revealedKey, setRevealedKey] = useState('');
  const [detail, setDetail] = useState(null);

  const loadSites = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await apiGet('/api/ai-kit/admin/sites');
      if (response?.success === false) {
        throw new Error(response.message || 'サイト一覧の取得に失敗しました');
      }
      setSites(asList(response));
    } catch (loadError) {
      console.error('AIキットサイト一覧エラー:', loadError);
      setError(loadError.message || 'サイト一覧の取得に失敗しました');
      setSites([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSites();
  }, []);

  const openCreate = () => {
    setMode('create');
    setSelectedId(null);
    setDetail(null);
    setForm(emptySiteForm());
    setRevealedKey('');
    setError('');
  };

  const openEdit = async (siteId) => {
    try {
      setSaving(true);
      setError('');
      setRevealedKey('');
      const response = await apiGet(`/api/ai-kit/admin/sites/${siteId}`);
      if (response?.success === false) {
        throw new Error(response.message || 'サイト詳細の取得に失敗しました');
      }
      const site = asObject(response);
      if (!site?.id) {
        throw new Error('サイト詳細が空です');
      }
      setSelectedId(site.id);
      setDetail(site);
      setForm(siteToForm(site));
      setMode('edit');
    } catch (detailError) {
      console.error('AIキットサイト詳細エラー:', detailError);
      setError(detailError.message || 'サイト詳細の取得に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const backToList = () => {
    setMode('list');
    setSelectedId(null);
    setDetail(null);
    setForm(emptySiteForm());
    setError('');
  };

  const handleCreate = async () => {
    const payload = buildSitePayload(form, { includeSlug: true });
    if (!payload.name || !payload.slug || !payload.publicUrl) {
      setError('名称、slug、公開URLは必須です。');
      return;
    }
    if (!payload.publicUrl.startsWith('https://')) {
      setError('公開URLは https:// で始めてください。');
      return;
    }
    if (!payload.allowedSources.length) {
      setError('利用できる source を1つ以上選んでください。');
      return;
    }

    try {
      setSaving(true);
      setError('');
      const response = await apiPost('/api/ai-kit/admin/sites', payload);
      if (response?.success === false) {
        throw new Error(response.message || 'サイトの作成に失敗しました');
      }
      const created = asObject(response) || response;
      setRevealedKey(created?.siteKey || '');
      await loadSites();
      if (created?.id) {
        setSelectedId(created.id);
        setDetail(created);
        setForm(siteToForm(created));
        setMode('edit');
      } else {
        setMode('list');
      }
    } catch (createError) {
      console.error('AIキットサイト作成エラー:', createError);
      setError(createError.message || 'サイトの作成に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async () => {
    if (!selectedId) return;
    const payload = buildSitePayload(form);
    if (!payload.name || !payload.publicUrl) {
      setError('名称と公開URLは必須です。');
      return;
    }
    if (!payload.publicUrl.startsWith('https://')) {
      setError('公開URLは https:// で始めてください。');
      return;
    }
    if (!payload.allowedSources.length) {
      setError('利用できる source を1つ以上選んでください。');
      return;
    }

    try {
      setSaving(true);
      setError('');
      const response = await apiPut(`/api/ai-kit/admin/sites/${selectedId}`, payload);
      if (response?.success === false) {
        throw new Error(response.message || 'サイトの更新に失敗しました');
      }
      const updated = asObject(response) || response;
      setDetail(updated);
      setForm(siteToForm(updated));
      await loadSites();
      alert('サイトを更新しました。');
    } catch (updateError) {
      console.error('AIキットサイト更新エラー:', updateError);
      setError(updateError.message || 'サイトの更新に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateKey = async () => {
    if (!selectedId) return;
    if (!window.confirm('サイトキーを再発行しますか？旧キーは直ちに無効になります。')) {
      return;
    }
    try {
      setSaving(true);
      setError('');
      const response = await apiPost(`/api/ai-kit/admin/sites/${selectedId}/regenerate-key`, {});
      if (response?.success === false) {
        throw new Error(response.message || 'キーの再発行に失敗しました');
      }
      const updated = asObject(response) || response;
      setDetail(updated);
      setForm(siteToForm(updated));
      setRevealedKey(updated?.siteKey || '');
      await loadSites();
    } catch (regenError) {
      console.error('AIキットキー再発行エラー:', regenError);
      setError(regenError.message || 'キーの再発行に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  if (mode === 'create' || mode === 'edit') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-gray-900">
              {mode === 'create' ? '事業所サイトを作成' : '事業所サイトを編集'}
            </h3>
            {mode === 'edit' && detail ? (
              <p className="mt-1 text-sm text-gray-600">
                slug: <span className="font-mono">{detail.slug}</span>
                {' / '}
                key: <span className="font-mono">{detail.keyPrefix || '-'}</span>
              </p>
            ) : (
              <p className="mt-1 text-sm text-gray-600">
                作成時だけサイトキー平文が返ります。slug はあとから変更できません。
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={backToList}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            一覧へ戻る
          </button>
        </div>

        <SiteKeyBanner siteKey={revealedKey} onClear={() => setRevealedKey('')} />

        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 rounded-xl border border-gray-200 bg-white p-5 md:grid-cols-2">
          <label className="block md:col-span-2">
            <span className="mb-1 block text-sm font-medium text-gray-700">名称</span>
            <input
              className={inputClassName}
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="〇〇事業所"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">slug（識別子）</span>
            <input
              className={inputClassName}
              value={form.slug}
              disabled={mode === 'edit'}
              onChange={(event) => setForm((prev) => ({ ...prev, slug: event.target.value }))}
              placeholder="office-a"
            />
            <span className="mt-1.5 block text-xs leading-5 text-gray-500">
              事業所サイトをシステム内で区別する英数字のIDです。英小文字・数字・ハイフンのみ（2〜63文字）。
              例: <span className="font-mono">office-a</span>。作成後は変更できません。
            </span>
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">有効</span>
            <select
              className={inputClassName}
              value={form.enabled ? '1' : '0'}
              onChange={(event) => setForm((prev) => ({ ...prev, enabled: event.target.value === '1' }))}
            >
              <option value="1">有効</option>
              <option value="0">無効</option>
            </select>
          </label>

          <label className="block md:col-span-2">
            <span className="mb-1 block text-sm font-medium text-gray-700">公開URL（https）</span>
            <input
              className={inputClassName}
              value={form.publicUrl}
              onChange={(event) => setForm((prev) => ({ ...prev, publicUrl: event.target.value }))}
              placeholder="https://example.example/kit/office-a/"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="mb-1 block text-sm font-medium text-gray-700">許可オリジン（1行またはカンマ区切り）</span>
            <textarea
              className={inputClassName}
              rows={3}
              value={form.allowedOriginsText}
              onChange={(event) => setForm((prev) => ({ ...prev, allowedOriginsText: event.target.value }))}
              placeholder="https://example.example"
            />
          </label>

          <div className="md:col-span-2">
            <span className="mb-2 block text-sm font-medium text-gray-700">利用できる source</span>
            <SourceCheckboxes
              values={form.allowedSources}
              onChange={(allowedSources) => setForm((prev) => ({ ...prev, allowedSources }))}
            />
          </div>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">分あたり上限</span>
            <input
              type="number"
              min="1"
              className={inputClassName}
              value={form.rateLimitPerMinute}
              onChange={(event) => setForm((prev) => ({ ...prev, rateLimitPerMinute: event.target.value }))}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">日あたり上限</span>
            <input
              type="number"
              min="1"
              className={inputClassName}
              value={form.rateLimitPerDay}
              onChange={(event) => setForm((prev) => ({ ...prev, rateLimitPerDay: event.target.value }))}
            />
          </label>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          {mode === 'edit' ? (
            <button
              type="button"
              onClick={handleRegenerateKey}
              disabled={saving}
              className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
            >
              キー再発行
            </button>
          ) : null}
          <button
            type="button"
            onClick={mode === 'create' ? handleCreate : handleUpdate}
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? '処理中...' : mode === 'create' ? '作成' : '保存'}
          </button>
        </div>

        {mode === 'edit' && detail ? (
          <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600">
            作成: {formatDateTime(detail.createdAt)} / 更新: {formatDateTime(detail.updatedAt)}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">事業所サイト</h3>
          <p className="mt-1 text-sm text-gray-600">配布URLとサイトキー、利用可能なAI種別を管理します。</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          サイトを作成
        </button>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <SiteKeyBanner siteKey={revealedKey} onClear={() => setRevealedKey('')} />

      {loading ? (
        <div className="rounded-xl border border-gray-200 bg-white px-4 py-12 text-center text-gray-600">
          読み込み中...
        </div>
      ) : sites.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-12 text-center text-gray-500">
          登録済みのサイトはありません
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">名称</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">slug</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">キー先頭</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">source</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">状態</th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase text-gray-500">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sites.map((site) => (
                <tr key={site.id}>
                  <td className="px-4 py-3">
                    <div className="text-sm font-medium text-gray-900">{site.name}</div>
                    <div className="mt-1 break-all text-xs text-gray-500">{site.publicUrl}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-sm text-gray-700">{site.slug}</td>
                  <td className="px-4 py-3 font-mono text-sm text-gray-700">{site.keyPrefix || '-'}</td>
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {(site.allowedSources || []).map((source) => PROFILE_LABELS[source] || source).join('、') || '-'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${
                      site.enabled === false
                        ? 'bg-gray-100 text-gray-600'
                        : 'bg-green-100 text-green-700'
                    }`}>
                      {site.enabled === false ? '無効' : '有効'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(site.id)}
                      className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                    >
                      編集
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const ProfilesPanel = () => {
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [form, setForm] = useState({
    displayName: '',
    systemPrompt: '',
    syllabusText: '',
    syllabusFileName: '',
  });

  const loadProfiles = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await apiGet('/api/ai-kit/admin/profiles');
      if (response?.success === false) {
        throw new Error(response.message || 'プロフィール一覧の取得に失敗しました');
      }
      setProfiles(asList(response).map((row) => normalizeProfile(row)));
    } catch (loadError) {
      console.error('AIキットプロフィール一覧エラー:', loadError);
      setError(loadError.message || 'プロフィール一覧の取得に失敗しました');
      setProfiles([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles();
  }, []);

  const openProfile = async (profileKey) => {
    try {
      setSaving(true);
      setError('');
      const response = await apiGet(`/api/ai-kit/admin/profiles/${profileKey}`);
      if (response?.success === false) {
        throw new Error(response.message || 'プロフィール詳細の取得に失敗しました');
      }
      const profile = normalizeProfile(asObject(response), profileKey);
      if (!profile?.profileKey) {
        throw new Error('プロフィール詳細が空です');
      }
      setSelectedKey(profile.profileKey);
      setForm({
        displayName: profile.displayName || PROFILE_LABELS[profileKey] || profileKey,
        systemPrompt: profile.systemPrompt || '',
        syllabusText: profile.syllabusText || '',
        syllabusFileName: profile.syllabusFileName || '',
      });
    } catch (detailError) {
      console.error('AIキットプロフィール詳細エラー:', detailError);
      setError(detailError.message || 'プロフィール詳細の取得に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!selectedKey) return;
    try {
      setSaving(true);
      setError('');
      const response = await apiPut(`/api/ai-kit/admin/profiles/${selectedKey}`, {
        displayName: form.displayName.trim(),
        systemPrompt: form.systemPrompt,
        syllabusText: form.syllabusText,
        syllabusFileName: form.syllabusFileName || undefined,
      });
      if (response?.success === false) {
        throw new Error(response.message || 'プロフィールの更新に失敗しました');
      }
      const updated = normalizeProfile(asObject(response) || response, selectedKey);
      setForm({
        displayName: updated.displayName || form.displayName,
        systemPrompt: updated.systemPrompt || form.systemPrompt,
        syllabusText: updated.syllabusText || form.syllabusText,
        syllabusFileName: updated.syllabusFileName || form.syllabusFileName,
      });
      await loadProfiles();
      alert('プロフィールを保存しました。文字化けしていた場合は、この保存でDB側も正しい日本語に更新されます。');
    } catch (saveError) {
      console.error('AIキットプロフィール更新エラー:', saveError);
      setError(saveError.message || 'プロフィールの更新に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const handleClearSyllabus = async () => {
    if (!selectedKey) return;
    if (!window.confirm('シラバス本文とファイル名をクリアしますか？')) return;
    try {
      setSaving(true);
      setError('');
      const response = await apiPut(`/api/ai-kit/admin/profiles/${selectedKey}`, {
        displayName: form.displayName.trim(),
        systemPrompt: form.systemPrompt,
        clearSyllabus: true,
      });
      if (response?.success === false) {
        throw new Error(response.message || 'シラバスのクリアに失敗しました');
      }
      setForm((prev) => ({
        ...prev,
        syllabusText: '',
        syllabusFileName: '',
      }));
      await loadProfiles();
    } catch (clearError) {
      console.error('シラバスクリアエラー:', clearError);
      setError(clearError.message || 'シラバスのクリアに失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const handleSyllabusFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setForm((prev) => ({
        ...prev,
        syllabusText: text,
        syllabusFileName: file.name,
      }));
    } catch (fileError) {
      console.error('シラバスファイル読込エラー:', fileError);
      setError('シラバスファイルの読み込みに失敗しました。');
    } finally {
      event.target.value = '';
    }
  };

  const sortedProfiles = useMemo(() => {
    const order = PROFILE_KEYS.map((item) => item.value);
    return [...profiles].sort((a, b) => {
      const aKey = a.profileKey || a.profile_key || '';
      const bKey = b.profileKey || b.profile_key || '';
      return order.indexOf(aKey) - order.indexOf(bKey);
    });
  }, [profiles]);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold text-gray-900">AIプロフィール</h3>
        <p className="mt-1 text-sm text-gray-600">
          子供用／学習用AIのシステムプロンプトとシラバスを編集します。
          初期データが文字化けしている場合は、開いた時点で表示を復元します。保存するとDBも直ります。
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="rounded-xl border border-gray-200 bg-white p-3">
          {loading ? (
            <div className="px-2 py-8 text-center text-sm text-gray-600">読み込み中...</div>
          ) : sortedProfiles.length === 0 ? (
            <div className="px-2 py-8 text-center text-sm text-gray-500">プロフィールがありません</div>
          ) : (
            <ul className="space-y-1">
              {sortedProfiles.map((profile) => {
                const key = profile.profileKey || profile.profile_key;
                const active = key === selectedKey;
                return (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => openProfile(key)}
                      className={`w-full rounded-lg px-3 py-3 text-left ${
                        active
                          ? 'bg-indigo-50 text-indigo-900'
                          : 'text-gray-800 hover:bg-gray-50'
                      }`}
                    >
                      <div className="text-sm font-semibold">
                        {profile.displayName || PROFILE_LABELS[key] || key}
                      </div>
                      <div className="mt-1 font-mono text-xs text-gray-500">{key}</div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          {!selectedKey ? (
            <div className="py-16 text-center text-sm text-gray-500">
              左のプロフィールを選んで編集してください。
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-gray-500">profile_key</div>
                <div className="mt-1 font-mono text-sm text-gray-800">{selectedKey}</div>
              </div>

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">表示名</span>
                <input
                  className={inputClassName}
                  value={form.displayName}
                  onChange={(event) => setForm((prev) => ({ ...prev, displayName: event.target.value }))}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">システムプロンプト</span>
                <textarea
                  className={inputClassName}
                  rows={10}
                  value={form.systemPrompt}
                  onChange={(event) => setForm((prev) => ({ ...prev, systemPrompt: event.target.value }))}
                />
              </label>

              <div className="space-y-2">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <label className="block flex-1">
                    <span className="mb-1 block text-sm font-medium text-gray-700">シラバス／参考テキスト</span>
                    <textarea
                      className={inputClassName}
                      rows={10}
                      value={form.syllabusText}
                      onChange={(event) => setForm((prev) => ({ ...prev, syllabusText: event.target.value }))}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                    テキストファイルを読み込む
                    <input type="file" accept=".txt,.md,.csv,text/*" className="hidden" onChange={handleSyllabusFile} />
                  </label>
                  <span className="text-xs text-gray-500">
                    ファイル名: {form.syllabusFileName || '未設定'}
                  </span>
                  <button
                    type="button"
                    onClick={handleClearSyllabus}
                    disabled={saving}
                    className="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    シラバスをクリア
                  </button>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving ? '処理中...' : '保存'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const AIKitAdminManagement = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'profiles' ? 'profiles' : 'sites';

  const setActiveTab = (tab) => {
    if (tab === 'profiles') {
      setSearchParams({ tab: 'profiles' });
      return;
    }
    setSearchParams({});
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-800">匿名AIキット管理</h2>
        <p className="mt-1 text-sm text-gray-600">
          事業所向け匿名AIの配布サイトと、プロンプト／シラバスを管理します。質問API本体は未接続です。
        </p>
      </div>

      <div className="border-b border-gray-200">
        <nav className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('sites')}
            className={`px-6 py-3 text-sm font-medium transition-colors ${
              activeTab === 'sites'
                ? 'border-b-2 border-indigo-600 text-indigo-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            事業所サイト
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profiles')}
            className={`px-6 py-3 text-sm font-medium transition-colors ${
              activeTab === 'profiles'
                ? 'border-b-2 border-indigo-600 text-indigo-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            AIプロフィール
          </button>
        </nav>
      </div>

      <div>
        {activeTab === 'sites' ? <SitesPanel /> : <ProfilesPanel />}
      </div>
    </div>
  );
};

export default AIKitAdminManagement;
