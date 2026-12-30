/** Sends a picture to the one-time address the API gave out. False when storage did not take it. */
export const sendPicture = async (signedUrl: string, picture: Blob): Promise<boolean> => {
  try {
    const response = await fetch(signedUrl, {
      method: 'PUT',
      body: picture,
      headers: { 'Content-Type': picture.type },
    });
    return response.ok;
  } catch {
    return false;
  }
};
