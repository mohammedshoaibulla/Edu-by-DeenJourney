import { clearAccessToken } from './firebase';

export interface MeetSpaceResponse {
  name: string;
  meetingUri: string;
  meetingCode: string;
}

export interface DriveUploadResponse {
  id: string;
  name: string;
  webViewLink: string;
  webContentLink?: string;
}

/**
 * Creates a real Google Meet space using the authenticated user's OAuth token.
 */
export async function createGoogleMeetSpace(accessToken: string): Promise<MeetSpaceResponse> {
  const res = await fetch('https://meet.googleapis.com/v2/spaces', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });

  if (!res.ok) {
    const errText = await res.text();
    let msg = `Google Meet API returned ${res.status}`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) msg = parsed.error.message;
    } catch {
      // keep fallback message
    }
    if (res.status === 401 || res.status === 403) {
      clearAccessToken(true);
      if (msg.toLowerCase().includes('insufficient') || res.status === 403) {
        throw new Error(
          'Google Meet permission is required. Click the button again and check the Google Meet permission box when signing in.'
        );
      }
    }
    throw new Error(msg);
  }

  const data = (await res.json()) as MeetSpaceResponse;
  return data;
}

/**
 * Fetches metadata for an existing Google Meet space.
 */
export async function getGoogleMeetSpace(
  accessToken: string,
  spaceName: string
): Promise<MeetSpaceResponse> {
  const normalized = spaceName.startsWith('spaces/') ? spaceName : `spaces/${spaceName}`;
  const res = await fetch(`https://meet.googleapis.com/v2/${normalized}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw new Error(`Unable to inspect Google Meet space (${res.status})`);
  }

  return (await res.json()) as MeetSpaceResponse;
}

/**
 * Uploads a recorded classroom WebM video directly to the user's Google Drive
 * using the least-privilege drive.file scope, and configures link sharing for students.
 */
export async function uploadRecordingToDrive(
  accessToken: string,
  videoBlob: Blob,
  fileName: string
): Promise<DriveUploadResponse> {
  const metadata = {
    name: fileName.endsWith('.webm') ? fileName : `${fileName}.webm`,
    mimeType: videoBlob.type || 'video/webm',
    description: 'Recorded online classroom session from EDU by DeenJourney.',
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', videoBlob, metadata.name);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,webContentLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    let msg = `Google Drive upload failed (${uploadRes.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) msg = parsed.error.message;
    } catch {
      // fallback
    }
    throw new Error(msg);
  }

  const fileData = (await uploadRes.json()) as DriveUploadResponse;

  // Attempt to grant read-only access with link so enrolled students can review the recording
  try {
    await fetch(`https://www.googleapis.com/drive/v3/files/${fileData.id}/permissions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    });
  } catch {
    // Organization policies may restrict public sharing; file remains saved in owner's Drive
  }

  return fileData;
}

/**
 * Deletes an app-created recording file from Google Drive.
 * MUST ONLY be called after explicit user confirmation in the UI.
 */
export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok && res.status !== 404) {
    throw new Error(`Could not delete file from Google Drive (${res.status})`);
  }
}
