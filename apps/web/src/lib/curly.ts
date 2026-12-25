/** Words from outside the site's own files (a commit's title, the shared bio) in this site's marks: “ ” and ’. */
export const curly = (text: string): string =>
  text
    .replace(/(^|[\s([{—–-])"/g, '$1“')
    .replaceAll('"', '”')
    .replace(/(^|[\s([{—–-])'(?!\d0s|em\b|til\b)/g, '$1‘')
    .replaceAll("'", '’')
