const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PORTA = 3000;
const CAMINHO_PIPER = 'C:\\piper-tts\\piper.exe';
const CAMINHO_MODELO = 'C:\\piper-tts\\pt_BR-faber-medium.onnx';

/** Aplica cabeçalhos CORS para permitir requisições do tablet. */
function aplicarCors(res) {
	res.setHeader('Access-Control-Allow-Origin', '*');
	res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
	res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

/** Gera áudio via Piper em arquivo temporário e envia como WAV. */
function sintetizarEEnviar(texto, res) {
	const arquivoTemp = path.join(os.tmpdir(), `piper_${Date.now()}.wav`);

	const piper = spawn(CAMINHO_PIPER, [
		'--model', CAMINHO_MODELO,
		'--output_file', arquivoTemp
	]);

	piper.stdin.write(texto);
	piper.stdin.end();

	piper.on('close', () => {
		fs.readFile(arquivoTemp, (erroLeitura, dadosAudio) => {
			fs.unlink(arquivoTemp, () => {});

			if (erroLeitura) {
				res.writeHead(500);
				return res.end('Erro ao ler áudio gerado');
			}

			res.writeHead(200, {
				'Content-Type': 'audio/wav',
				'Content-Length': dadosAudio.length
			});
			res.end(dadosAudio);
		});
	});

	piper.stderr.on('data', (erro) => {
		console.log('Log do Piper:', erro.toString());
	});
}

/** Trata requisição POST /tts com JSON { texto }. */
function tratarPostTts(req, res) {
	let corpo = '';

	req.on('data', (pedaco) => {
		corpo += pedaco.toString();
	});

	req.on('end', () => {
		try {
			const dados = JSON.parse(corpo);
			const texto = dados.texto;

			if (!texto) {
				res.writeHead(400);
				return res.end('Texto ausente');
			}

			sintetizarEEnviar(texto, res);
		} catch (erro) {
			res.writeHead(500);
			res.end('Erro interno no servidor');
		}
	});
}

const servidor = http.createServer((req, res) => {
	aplicarCors(res);

	if (req.method === 'OPTIONS') {
		res.writeHead(200);
		res.end();
		return;
	}

	if (req.method === 'POST' && req.url === '/tts') {
		tratarPostTts(req, res);
		return;
	}

	res.writeHead(404);
	res.end('Rota não encontrada');
});

servidor.listen(PORTA, '0.0.0.0', () => {
	console.log(`[ON] Servidor TTS Privado rodando na porta ${PORTA}`);
	console.log(`O seu dispositivo móvel deve conectar em: http://[SEU-IP]:${PORTA}/tts`);
});
