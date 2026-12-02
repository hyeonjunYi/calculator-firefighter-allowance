import { firebaseConfig } from './firebase-config.js';

const get = id => document.getElementById(id);
const status = message => { get('syncStatus').textContent = message; };

async function configureSync() {
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
    status('Firebase 설정이 필요합니다. 현재는 이 기기에 기록을 저장합니다.');
    return;
  }

  const base = 'https://www.gstatic.com/firebasejs/11.10.0';
  const [app, authApi, dbApi] = await Promise.all([
    import(base + '/firebase-app.js'),
    import(base + '/firebase-auth.js'),
    import(base + '/firebase-firestore.js')
  ]);
  const project = app.initializeApp(firebaseConfig);
  const auth = authApi.getAuth(project);
  const db = dbApi.getFirestore(project);
  const store = window.allowanceStore;
  const documentFor = (uid, name) => dbApi.doc(db, 'users', uid, 'allowance',
    name ? 'name-' + encodeURIComponent(name) : 'records');
  const observedRevisions = new Map();
  let busy = false;

  authApi.onAuthStateChanged(auth, user => {
    observedRevisions.clear();
    get('authForm').hidden = Boolean(user);
    get('syncActions').hidden = !user;
    status(user ? '로그인했습니다. 다른 기기에 저장한 기록은 불러오기 버튼으로 확인할 수 있습니다.' : '등록한 Firebase 계정으로 로그인하세요.');
  });

  function run(button, action) {
    return async event => {
      event?.preventDefault();
      if (busy) return;
      busy = true;
      button.disabled = true;
      try { await action(); }
      catch (error) {
        status(error.message === 'revision-changed'
          ? '다른 기기에 저장된 기록이 있습니다. 클라우드 기록을 확인한 뒤 다시 저장하세요.'
          : '작업을 완료하지 못했습니다. 로그인과 연결 설정을 확인하세요. (' + (error.code || '연결 오류') + ')');
      } finally {
        busy = false;
        button.disabled = false;
      }
    };
  }

  get('authForm').onsubmit = run(get('authForm').querySelector('button'), async () => {
    try { await authApi.signInWithEmailAndPassword(auth, get('email').value, get('password').value); }
    finally { get('password').value = ''; }
  });

  get('pullCloud').onclick = run(get('pullCloud'), async () => {
    const name = store.name();
    const ref = documentFor(auth.currentUser.uid, name);
    const snapshot = await dbApi.getDocFromServer(ref);
    if (name !== store.name()) return;
    if (!snapshot.exists()) {
      observedRevisions.set(ref.path, 0);
      status('클라우드에 저장한 기록이 없습니다.');
      return;
    }
    const record = snapshot.data();
    if (record.schema !== 1 || !Array.isArray(record.profiles) || !Array.isArray(record.entries)) {
      status('클라우드 기록 형식을 확인할 수 없습니다.');
      return;
    }
    const local = store.get();
    const differs = JSON.stringify([local.profiles, local.entries]) !== JSON.stringify([record.profiles, record.entries]);
    if (differs && (local.entries.length || local.profiles.length)
      && !confirm('클라우드 기록으로 이 기기의 근무정보와 달력 기록을 교체할까요?')) return;
    if (!store.replace(name, { profiles: record.profiles, entries: record.entries })) return;
    observedRevisions.set(ref.path, record.revision);
    status('클라우드 기록을 불러왔습니다.');
  });

  get('pushCloud').onclick = run(get('pushCloud'), async () => {
    const ref = documentFor(auth.currentUser.uid, store.name());
    const { profiles, entries } = store.get();
    const payload = structuredClone({ schema: 1, profiles, entries });
    const savedRevision = await dbApi.runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref);
      const revision = snapshot.exists() ? snapshot.data().revision : 0;
      if (revision !== (observedRevisions.get(ref.path) ?? 0)) throw new Error('revision-changed');
      transaction.set(ref, { ...payload, revision: revision + 1, updatedAt: dbApi.serverTimestamp() });
      return revision + 1;
    });
    observedRevisions.set(ref.path, savedRevision);
    status('클라우드에 저장했습니다.');
  });

  get('logout').onclick = run(get('logout'), () => authApi.signOut(auth));
}

configureSync().catch(() => status('Firebase를 불러오지 못했습니다. 이 기기의 저장 기능은 계속 사용할 수 있습니다.'));
