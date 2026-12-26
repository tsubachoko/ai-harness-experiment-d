export const PORT = Number(process.env.PORT || 3000);

/**
 * 要求の本文の上限。1 MB の JSON は、フォームの符号化で 3 倍を超えることがある。
 * それより余裕を持たせ、大きすぎる本文にも画面で理由を示せるようにする。
 */
export const MAX_REQUEST_BYTES = 32 * 1024 * 1024;
