const fileBaseName = (key) => {
  if (!key) return '';
  const name = String(key).split('/').pop() || '';
  try {
    return decodeURIComponent(name);
  } catch (error) {
    return name;
  }
};

export const sectionDisplayName = (section) => {
  const title = String(section?.section_title || section?.video_title || section?.label || '').trim();
  if (title) return title;
  return fileBaseName(section?.text_file_key).replace(/\.md$/i, '').trim();
};

export const orderedSectionNames = (links) => [...(Array.isArray(links) ? links : [])]
  .sort((left, right) => Number(left.link_order || 0) - Number(right.link_order || 0))
  .map(sectionDisplayName)
  .filter(Boolean);

export const sectionNumberFromMarkdown = (markdown) => {
  const match = String(markdown || '').match(/\*\*セクション番号\*\*:\s*(\d+)/);
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isInteger(number) && number > 0 ? number : null;
};

export const sectionNameForNumber = (names, number) => {
  const index = Number(number) - 1;
  if (!Number.isInteger(index) || index < 0) return '';
  return names[index] || '';
};
