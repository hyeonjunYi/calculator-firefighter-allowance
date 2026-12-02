import { firebaseConfig } from './firebase-config.js';

const get = id => document.getElementById(id);
const status = message => {
  get('syncStatus').textContent = message;
  get('cloudStatus').textContent = message;
};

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
  const observed = new Map();
  let queue = Promise.resolve();
  const payloadFor = ({ profiles, entries }) => ({ schema: 1, profiles, entries });
  const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const selection = () => ({ uid: auth.currentUser?.uid, name: store.name() });
  const isCurrent = ({ uid, name }) => uid === auth.currentUser?.uid && name === store.name();
  function enqueue(action, button) {
    if (button?.disabled) return;
    if (button) button.disabled = true;
    queue = queue.then(action).catch(error => {
      status(error.message === 'revision-changed'
        ? '다른 기기에서 기록을 변경했습니다. 이 기기의 기록은 보존했습니다. 기기 연동에서 클라우드 기록을 확인하세요.'
        : '연동 실패 (' + (error.code || '연결 오류') + '). 이 기기의 기록은 보존했습니다.');
    }).finally(() => {
      if (button) button.disabled = false;
    });
  }

  async function pull(target, manual = false) {
    if (!target.uid || !isCurrent(target)) return;
    const ref = documentFor(target.uid, target.name);
    const snapshot = await dbApi.getDocFromServer(ref);
    if (!isCurrent(target)) return;
    const local = payloadFor(store.get());
    if (!snapshot.exists()) {
      observed.set(ref.path, { revision: 0, data: structuredClone(local), needsUpload: true });
      status('이 이름의 클라우드 기록이 없습니다. 기존 기록을 보내려면 클라우드에 저장을 누르세요.');
      return;
    }
    const record = snapshot.data();
    if (record.schema !== 1 || !Array.isArray(record.profiles) || !Array.isArray(record.entries)) {
      status('클라우드 기록 형식을 확인할 수 없습니다.');
      return;
    }
    const cloud = payloadFor(record);
    const old = observed.get(ref.path);
    const hasLocal = local.profiles.length || local.entries.length;
    if (!sameData(local, cloud) && hasLocal && !sameData(local, old?.data)) {
      if (!manual || !confirm('클라우드 기록으로 이 기기의 근무정보와 달력 기록을 교체할까요?')) {
        status('이 기기와 클라우드 기록이 다릅니다. 기기 연동에서 클라우드 기록을 확인하세요.');
        return;
      }
    }
    if (!sameData(local, cloud) && !store.replace(target.name, cloud)) return;
    observed.set(ref.path, { revision: record.revision, data: structuredClone(cloud) });
    status('클라우드 기록을 불러왔습니다.');
  }

  async function push(target, automatic = false) {
    if (!target.uid || !isCurrent(target)) return;
    const ref = documentFor(target.uid, target.name);
    const previous = observed.get(ref.path);
    if (automatic && !previous) return;
    const payload = structuredClone(payloadFor(store.get()));
    if (automatic && !previous.needsUpload && sameData(payload, previous.data)) return;
    const savedRevision = await dbApi.runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref);
      const revision = snapshot.exists() ? snapshot.data().revision : 0;
      if (revision !== (previous?.revision ?? 0)) throw new Error('revision-changed');
      transaction.set(ref, { ...payload, revision: revision + 1, updatedAt: dbApi.serverTimestamp() });
      return revision + 1;
    });
    if (!isCurrent(target)) return;
    observed.set(ref.path, { revision: savedRevision, data: payload });
    status('클라우드에 저장했습니다.');
  }

  function run(button, action) {
    return event => {
      event?.preventDefault();
      enqueue(action, button);
    };
  }
  authApi.onAuthStateChanged(auth, user => {
    observed.clear();
    get('authForm').hidden = Boolean(user);
    get('syncActions').hidden = !user;
    status(user ? '클라우드 기록을 확인하고 있습니다.' : '등록한 Firebase 계정으로 로그인하세요.');
    if (user) {
      const target = selection();
      enqueue(() => pull(target));
    }
  });
  window.addEventListener('allowance-record-opened', () => {
    const target = selection();
    if (target.uid) enqueue(() => pull(target));
  });
  window.addEventListener('allowance-record-edited', () => {
    const target = selection();
    if (target.uid) enqueue(() => push(target, true));
  });
  get('authForm').onsubmit = run(get('authForm').querySelector('button'), async () => {
    try { await authApi.signInWithEmailAndPassword(auth, get('email').value, get('password').value); }
    finally { get('password').value = ''; }
  });
  get('pullCloud').onclick = run(get('pullCloud'), () => pull(selection(), true));
  get('pushCloud').onclick = run(get('pushCloud'), () => push(selection()));
  get('logout').onclick = run(get('logout'), () => authApi.signOut(auth));
}

configureSync().catch(() => status('Firebase를 불러오지 못했습니다. 이 기기의 저장 기능은 계속 사용할 수 있습니다.'));
