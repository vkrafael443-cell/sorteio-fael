import express from 'express';
import cors from 'cors';
import admin from 'firebase-admin';

const app = express();
app.use(cors());
app.use(express.json());

admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
});
const db = admin.firestore();

// ===== SITE (FRONT-END) DENTRO DO SERVIDOR =====
app.get('/', (req, res) => {
  res.send(`
<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Vídeo de IA Grátis</title>
<style>
*{box-sizing:border-box;font-family:Arial}
body{background:#000;color:#fff;margin:0;padding:20px}
.box{max-width:650px;margin:auto;border:2px solid #00ff88;border-radius:16px;padding:20px;box-shadow:0 0 25px rgba(0,255,136,.4)}
h1{color:#00ff88;text-align:center;margin:0}
.autor{text-align:center;font-size:11px;color:#aaa;margin:5px 0 20px}
input,textarea,select{width:100%;padding:12px;margin:8px 0;border-radius:10px;border:1px solid #00ff88;background:#111;color:#fff}
button{width:100%;padding:14px;background:#00ff88;color:#000;font-weight:bold;border:none;border-radius:10px;margin-top:8px;cursor:pointer;font-size:16px}
.hidden{display:none}
video{width:100%;border-radius:10px;margin-top:15px}
a{color:#00ff88;font-weight:bold}
</style>
</head>
<body>
<div class="box">
<h1>Vídeo de IA Grátis</h1>
<div class="autor">site criado por Deyvid Rafael Guimarães Souto</div>

<div id="telaLogin">
<button id="btnGoogle">Entrar com Google</button>
<input id="email" type="email" placeholder="Seu e-mail">
<input id="senhaLogin" type="password" placeholder="Sua senha">
<button id="btnEmail">Entrar / Criar conta com E-mail</button>
</div>

<div id="telaSenha" class="hidden">
<input id="pass" type="password" placeholder="Senha de acesso ao gerador">
<button onclick="liberar()">Liberar Gerador</button>
</div>

<div id="app" class="hidden">
<p>Logado como: <b id="userEmail"></b> | Restantes hoje: <b id="count">10</b>/10</p>
<textarea id="prompt" rows="4" placeholder="Descreva a história ou o vídeo..."></textarea>
<select id="duracao"><option value="5">5 segundos</option><option value="10">10 segundos</option><option value="30">30 segundos</option><option value="60">1 minuto</option></select>
<select id="qualidade"><option>720p</option><option>1080p</option><option>4K</option></select>
<select id="modo"><option>Inteiro</option><option>Em partes separadas</option></select>
<button onclick="gerar()">GERAR VÍDEO GRÁTIS</button>
<p id="status"></p><div id="resultado"></div>
</div>
</div>

<script type="module">
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// COLE AQUI DO FIREBASE
const firebaseConfig = { apiKey:"SUA_API_KEY", authDomain:"SEU_PROJETO.firebaseapp.com", projectId:"SEU_PROJETO", appId:"SEU_APP_ID" };

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let userAtual = null;

function logado(user){
  userAtual = user;
  document.getElementById('userEmail').innerText = user.email;
  document.getElementById('telaLogin').classList.add('hidden');
  document.getElementById('telaSenha').classList.remove('hidden');
}
document.getElementById('btnGoogle').onclick = async()=> logado((await signInWithPopup(auth, new GoogleAuthProvider())).user);
document.getElementById('btnEmail').onclick = async()=>{
  const e=document.getElementById('email').value, s=document.getElementById('senhaLogin').value;
  try{ logado((await signInWithEmailAndPassword(auth,e,s)).user) }
  catch{ logado((await createUserWithEmailAndPassword(auth,e,s)).user) }
};
window.liberar = ()=>{
  if(document.getElementById('pass').value==='951392'){
    document.getElementById('telaSenha').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
  } else alert('Senha errada');
};
window.gerar = async()=>{
  const prompt=document.getElementById('prompt').value;
  if(!prompt) return alert('Escreva o prompt');
  document.getElementById('status').innerText='Gerando... aguarde 1-3 minutos';
  const token = await userAtual.getIdToken();
  const res = await fetch('/gerar',{
    method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
    body: JSON.stringify({prompt, duracao:document.getElementById('duracao').value})
  });
  const data = await res.json();
  if(data.erro) return document.getElementById('status').innerText=data.erro;
  document.getElementById('count').innerText=data.restantes;
  document.getElementById('status').innerText='Pronto!';
  document.getElementById('resultado').innerHTML='<video controls src="'+data.videoUrl+'"></video><br><br><a href="'+data.videoUrl+'" download>Baixar vídeo</a>';
};
<\/script>
</body>
</html>
  `);
});

// ===== SERVIDOR QUE GERA O VÍDEO =====
app.post('/gerar', async(req,res)=>{
  try{
    const token = req.headers.authorization.split(' ')[1];
    const user = await admin.auth().verifyIdToken(token);
    const hoje = new Date().toISOString().slice(0,10);
    const ref = db.collection('usuarios').doc(user.uid);
    const doc = await ref.get();
    let usos = (doc.exists && doc.data().data===hoje) ? doc.data().usos : 0;
    if(usos>=10) return res.json({erro:'Limite de 10 vídeos hoje atingido'});

    const resp = await fetch('https://api.replicate.com/v1/predictions',{
      method:'POST',
      headers:{'Authorization':`Token ${process.env.REPLICATE_API_TOKEN}`,'Content-Type':'application/json'},
      body: JSON.stringify({
        version:"COLOQUE_AQUI_O_MODELO_DE_VIDEO",
        input:{ prompt:req.body.prompt, duration:parseInt(req.body.duracao) }
      })
    });
    const pred = await resp.json();
    const videoUrl = pred.output?.[0] || pred.output;

    await ref.set({data:hoje, usos:usos+1});
    res.json({videoUrl, restantes:9-usos});
  }catch(e){ res.json({erro:'Erro: '+e.message}) }
});

app.listen(process.env.PORT||3000, ()=>console.log('Site no ar!'));