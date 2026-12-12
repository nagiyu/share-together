const REGISTRATION_COMPLETED_KEY = 'share-together:user-registration-completed';
const ERROR_MESSAGES = {
  USER_REGISTRATION_AUTO_CALL_FAILED: 'ユーザー登録 API の自動実行に失敗しました',
} as const;

// レイアウトと画面の両方から呼ばれるため、実行中の登録を共有して、ユーザー登録 API を 1 回にまとめる。
let pendingRegistration: Promise<void> | null = null;

/**
 * ユーザー登録 API を、このブラウザのセッションでまだ成功していなければ呼ぶ。
 *
 * デフォルトの個人リストはユーザー登録の中で作られるため、それに頼る取得は、この完了を待ってから行う。
 * 失敗しても reject しない。待つ側は、登録できなかった場合も取得を続け、取得の失敗として扱う。
 */
export function ensureUserRegistered(): Promise<void> {
  if (window.sessionStorage.getItem(REGISTRATION_COMPLETED_KEY) === 'true') {
    return Promise.resolve();
  }

  if (pendingRegistration) {
    return pendingRegistration;
  }

  pendingRegistration = globalThis
    .fetch('/api/users', { method: 'POST' })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`status: ${response.status}`);
      }
      window.sessionStorage.setItem(REGISTRATION_COMPLETED_KEY, 'true');
    })
    .catch((error: unknown) => {
      console.error(ERROR_MESSAGES.USER_REGISTRATION_AUTO_CALL_FAILED, { error });
    })
    .finally(() => {
      // 失敗したときに、次の呼び出しで登録をやり直せるようにする。
      pendingRegistration = null;
    });

  return pendingRegistration;
}
