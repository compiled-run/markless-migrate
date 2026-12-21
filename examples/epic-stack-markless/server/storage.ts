// Reading a stored image from the S3-compatible object storage (Tigris), signed as the original signs it
// (app/utils/storage.server.ts). Uploads are out of this port's scope.
import { createHash, createHmac } from 'node:crypto';

const hmacSha256 = (key: string | Buffer, message: string) => createHmac('sha256', key).update(message).digest();
const sha256 = (message: string) => createHash('sha256').update(message).digest('hex');

function signatureKey(key: string, dateStamp: string, region: string, service: string) {
	return hmacSha256(hmacSha256(hmacSha256(hmacSha256(`AWS4${key}`, dateStamp), region), service), 'aws4_request');
}

function signedRequestInfo({ method, key, contentType, uploadDate }: { method: 'GET' | 'PUT'; key: string; contentType?: string; uploadDate?: string }) {
	const bucket = process.env.BUCKET_NAME;
	const region = process.env.AWS_REGION ?? '';
	const url = `${process.env.AWS_ENDPOINT_URL_S3}/${bucket}/${key}`;
	const endpoint = new URL(url);
	const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
	const dateStamp = amzDate.slice(0, 8);
	const headers = [
		...(contentType ? [`content-type:${contentType}`] : []),
		`host:${endpoint.host}`,
		'x-amz-content-sha256:UNSIGNED-PAYLOAD',
		`x-amz-date:${amzDate}`,
		...(uploadDate ? [`x-amz-meta-upload-date:${uploadDate}`] : []),
	];
	const signedHeaders = headers.map((h) => h.split(':')[0]).join(';');
	const canonicalRequest = [method, `/${bucket}/${key}`, '', `${headers.join('\n')}\n`, signedHeaders, 'UNSIGNED-PAYLOAD'].join('\n');
	const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
	const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256(canonicalRequest)].join('\n');
	const signature = createHmac('sha256', signatureKey(process.env.AWS_SECRET_ACCESS_KEY ?? '', dateStamp, region, 's3'))
		.update(stringToSign)
		.digest('hex');
	return {
		url,
		headers: {
			'X-Amz-Date': amzDate,
			'X-Amz-Content-SHA256': 'UNSIGNED-PAYLOAD',
			Authorization: [
				`AWS4-HMAC-SHA256 Credential=${process.env.AWS_ACCESS_KEY_ID}/${credentialScope}`,
				`SignedHeaders=${signedHeaders}`,
				`Signature=${signature}`,
			].join(', '),
		},
	};
}

export function getSignedGetRequestInfo(key: string) {
	return signedRequestInfo({ method: 'GET', key });
}

/** Stores a profile image the GitHub sign-up downloaded, as the original's uploadProfileImage does. */
export async function uploadProfileImage(userId: string, file: File) {
	const { createId } = await import('@paralleldrive/cuid2');
	const key = `users/${userId}/profile-images/${Date.now()}-${createId()}.${file.name.split('.').pop() || ''}`;
	const uploadDate = new Date().toISOString();
	const { url, headers } = signedRequestInfo({ method: 'PUT', key, contentType: file.type, uploadDate });
	const response = await fetch(url, {
		method: 'PUT',
		headers: { ...headers, 'Content-Type': file.type, 'X-Amz-Meta-Upload-Date': uploadDate },
		body: file,
	});
	if (!response.ok) {
		console.error(`Failed to upload file to storage. Server responded with ${response.status}: ${response.statusText}`);
		throw new Error(`Failed to upload object: ${key}`);
	}
	return key;
}
