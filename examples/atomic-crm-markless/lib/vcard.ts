// The contact's vCard (acrm/contacts/contactModel.ts `exportToVCard` and its helpers, copied as they are) and the
// download ExportVCardButton.tsx starts (the avatar embedded when it loads).
import { getOne, type Row } from './data.ts';

type Contact = Row;
type Company = Row;

/**
 * Escapes a text value according to the vCard 3.0 specification (RFC 2426):
 * backslashes, commas, semicolons and line breaks must be escaped, otherwise
 * a semicolon splits the value into components and a raw line break ends
 * the property line.
 */
function escapeText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/**
 * Folds a long line according to vCard specification (max 75 chars per line)
 * Continuation lines start with a space
 */
function foldLine(line: string): string {
  const maxLength = 75;
  if (line.length <= maxLength) return line;

  const result: string[] = [];
  let currentLine = line.substring(0, maxLength);
  let remaining = line.substring(maxLength);

  result.push(currentLine);

  while (remaining.length > 0) {
    // Continuation lines start with a space and can have 74 more chars
    const chunkSize = maxLength - 1;
    currentLine = " " + remaining.substring(0, chunkSize);
    remaining = remaining.substring(chunkSize);
    result.push(currentLine);
  }

  return result.join("\r\n");
}

/**
 * Converts a contact and their company to vCard 3.0 format
 */
export function exportToVCard(
  contact: Contact,
  company?: Company,
  photoData?: { base64: string; mimeType: string },
): string {
  const lines: string[] = [];

  // vCard header
  lines.push("BEGIN:VCARD");
  lines.push("VERSION:3.0");

  // Name (N: Family Name;Given Name;Additional Names;Honorific Prefixes;Honorific Suffixes)
  lines.push(
    `N:${escapeText(contact.last_name)};${escapeText(contact.first_name)};;;`,
  );

  // Formatted name
  lines.push(
    `FN:${escapeText(contact.first_name)} ${escapeText(contact.last_name)}`,
  );

  // Title/Job position
  if (contact.title) {
    lines.push(`TITLE:${escapeText(contact.title)}`);
  }

  // Organization
  if (company?.name) {
    lines.push(`ORG:${escapeText(company.name)}`);
  }

  // Emails
  if (contact.email_jsonb && contact.email_jsonb.length > 0) {
    contact.email_jsonb.forEach((emailObj: { email: string; type: string }) => {
      const type = emailObj.type.toUpperCase();
      lines.push(`EMAIL;TYPE=${type}:${emailObj.email}`);
    });
  }

  // Phone numbers
  if (contact.phone_jsonb && contact.phone_jsonb.length > 0) {
    contact.phone_jsonb.forEach((phoneObj: { number: string; type: string }) => {
      const type = phoneObj.type.toUpperCase();
      lines.push(`TEL;TYPE=${type}:${phoneObj.number}`);
    });
  }

  // LinkedIn URL
  if (contact.linkedin_url) {
    lines.push(`URL:${contact.linkedin_url}`);
  }

  // Background/Note
  if (contact.background) {
    lines.push(`NOTE:${escapeText(contact.background)}`);
  }

  // Photo/Avatar - vCard 3.0 format with base64 encoding
  if (photoData) {
    // Extract image type from MIME type (e.g., "image/png" -> "PNG")
    const imageType = photoData.mimeType.split("/")[1]?.toUpperCase() || "PNG";

    // vCard 3.0 format: PHOTO;ENCODING=b;TYPE=PNG:
    const photoLine = `PHOTO;ENCODING=b;TYPE=${imageType}:${photoData.base64}`;
    lines.push(foldLine(photoLine));
  }

  // vCard footer
  lines.push("END:VCARD");

  return lines.join("\r\n");
}

/** ExportVCardButton's click: the contact's company, its avatar as base64 when it loads, then a `.vcf` download. */
export async function downloadVCard(contact: Row): Promise<void> {
	const company = contact.company_id != null ? await getOne('companies', contact.company_id).catch(() => undefined) : undefined;
	let photoData: { base64: string; mimeType: string } | undefined;
	if (contact.avatar?.src) {
		try {
			const blob = await (await fetch(contact.avatar.src)).blob();
			const base64 = await new Promise<string>((resolve, reject) => {
				const reader = new FileReader();
				reader.onloadend = () => resolve(String(reader.result).split(',')[1] ?? '');
				reader.onerror = reject;
				reader.readAsDataURL(blob);
			});
			photoData = { base64, mimeType: blob.type || 'image/png' };
		} catch {
			// as the original: continue without the photo
		}
	}
	const url = URL.createObjectURL(new Blob([exportToVCard(contact, company, photoData)], { type: 'text/vcard;charset=utf-8' }));
	const link = document.createElement('a');
	link.href = url;
	link.download = `${contact.first_name}_${contact.last_name}.vcf`;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
}
