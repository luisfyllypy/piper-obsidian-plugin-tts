const { Plugin, Notice, PluginSettingTab, Setting, Platform, MarkdownView } = require('obsidian');

const DEFAULT_SETTINGS = {
	caminhoPiper: 'C:\\piper-tts\\piper.exe',
	caminhoModelo: 'C:\\piper-tts\\pt_BR-faber-medium.onnx',
	ipServidor: '192.168.1.7'
};

class HibridoTtsSettingTab extends PluginSettingTab {
	constructor(app, plugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display() {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl('h2', { text: 'Híbrido TTS - Configurações' });

		if (!Platform.isDesktopApp) {
			containerEl.createEl('p', {
				text: 'No Mobile, o áudio é processado via Servidor TTS Local (Windows) na rede Wi-Fi.'
			});
		}

		new Setting(containerEl)
			.setName('IP do Servidor')
			.setDesc('Endereço IP do PC Windows na rede Wi-Fi.')
			.addText((text) =>
				text
					.setPlaceholder('192.168.1.7')
					.setValue(this.plugin.settings.ipServidor)
					.onChange(async (value) => {
						this.plugin.settings.ipServidor = value.trim() || DEFAULT_SETTINGS.ipServidor;
						await this.plugin.saveSettings();
					})
			);

		if (!Platform.isDesktopApp) {
			return;
		}

		new Setting(containerEl)
			.setName('Caminho do Piper')
			.setDesc('Caminho completo para o executável do Piper.')
			.addText((text) =>
				text
					.setPlaceholder('C:\\piper-tts\\piper.exe')
					.setValue(this.plugin.settings.caminhoPiper)
					.onChange(async (value) => {
						this.plugin.settings.caminhoPiper = value.trim() || DEFAULT_SETTINGS.caminhoPiper;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName('Caminho do Modelo')
			.setDesc('Caminho completo para o modelo ONNX do Piper.')
			.addText((text) =>
				text
					.setPlaceholder('C:\\piper-tts\\pt_BR-faber-medium.onnx')
					.setValue(this.plugin.settings.caminhoModelo)
					.onChange(async (value) => {
						this.plugin.settings.caminhoModelo = value.trim() || DEFAULT_SETTINGS.caminhoModelo;
						await this.plugin.saveSettings();
					})
			);
	}
}

module.exports = class HibridoTtsPlugin extends Plugin {
	async onload() {
		await this.loadSettings();

		this.processoAudio = null;
		this.parandoIntencionalmente = false;
		this.filaTextosMobile = [];
		this.tocandoMobile = false;
		this.audioAtualMobile = null;
		this.bufferUrlsMobile = [];
		this.carregandoBuffer = false;

		this.construirPlayer();
		this.addSettingTab(new HibridoTtsSettingTab(this.app, this));

		this.registerEvent(
			this.app.workspace.on('layout-change', () => this.injetarBotaoCabecalho())
		);
		this.injetarBotaoCabecalho();
		this.addRibbonIcon('audio-file', 'Abrir Player TTS', () => this.togglePlayer());

		this.addCommand({
			id: 'ler-texto-selecionado',
			name: 'Ler Texto Selecionado',
			callback: () => this.executarLeitura(
				() => this.capturarTextoSelecionado(),
				'Nenhum texto selecionado.'
			)
		});

		this.addCommand({
			id: 'ler-nota-inteira',
			name: 'Ler Nota Inteira',
			callback: () => this.executarLeitura(
				() => this.capturarTextoNotaInteira(),
				'Nenhum texto para ler.'
			)
		});

		this.addCommand({
			id: 'parar-leitura',
			name: 'Parar Leitura',
			callback: () => this.pararLeitura()
		});
	}

	onunload() {
		this.pararLeitura();

		if (this.playerEl) {
			this.playerEl.remove();
			this.playerEl = null;
		}

		const botaoCabecalho = document.getElementById('tts-header-btn');
		if (botaoCabecalho) botaoCabecalho.remove();
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	/** Limpa o texto, exibe aviso se vazio e inicia a leitura. */
	async executarLeitura(capturarTexto, avisoVazio) {
		const textoBruto = await capturarTexto();
		let texto = textoBruto || '';

		if (!texto.trim()) {
			new Notice(avisoVazio);
			return;
		}

		texto = this.limparMarkdown(texto);
		await this.lerTexto(texto);
	}

	construirPlayer() {
		if (this.playerEl) return;

		this.playerEl = document.createElement('div');
		Object.assign(this.playerEl.style, {
			position: 'fixed',
			bottom: '40px',
			right: '40px',
			zIndex: '9999',
			backgroundColor: 'var(--background-secondary)',
			border: '1px solid var(--background-modifier-border)',
			borderRadius: '8px',
			padding: '10px',
			boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
			display: 'none',
			gap: '10px',
			alignItems: 'center'
		});

		const btnLerSelecao = this.criarBotaoPlayer('▶️ Ler Seleção', () =>
			this.executarLeitura(
				() => this.capturarTextoSelecionado(),
				'Nenhum texto selecionado.'
			)
		);

		const btnLerNota = this.criarBotaoPlayer('📄 Ler Nota', () =>
			this.executarLeitura(
				() => this.capturarTextoNotaInteira(),
				'Nenhum texto para ler.'
			)
		);

		const btnParar = this.criarBotaoPlayer('⏹️ Parar', () => this.pararLeitura());

		const btnFechar = this.criarBotaoPlayer('✖️ Fechar', () => {
			this.playerEl.style.display = 'none';
		});

		this.playerEl.append(btnLerSelecao, btnLerNota, btnParar, btnFechar);
		document.body.appendChild(this.playerEl);
	}

	criarBotaoPlayer(rotulo, aoClicar) {
		const botao = document.createElement('button');
		botao.textContent = rotulo;
		botao.style.cursor = 'pointer';
		botao.addEventListener('click', aoClicar);
		return botao;
	}

	togglePlayer() {
		if (!this.playerEl) return;
		const oculto = this.playerEl.style.display === 'none';
		this.playerEl.style.display = oculto ? 'flex' : 'none';
	}

	injetarBotaoCabecalho() {
		const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!activeView) return;

		const actionsContainer = activeView.containerEl.querySelector('.view-actions');
		if (!actionsContainer || actionsContainer.querySelector('#tts-header-btn')) return;

		const botao = document.createElement('button');
		botao.id = 'tts-header-btn';
		botao.type = 'button';
		botao.className = 'clickable-icon view-action';
		botao.textContent = '🔊';
		botao.setAttribute('aria-label', 'Abrir Player TTS');
		botao.addEventListener('click', () => this.togglePlayer());

		actionsContainer.prepend(botao);
	}

	async capturarTextoSelecionado() {
		const activeEditor = this.app.workspace.activeEditor;
		if (activeEditor?.editor) {
			const selecao = activeEditor.editor.getSelection();
			if (selecao) return selecao;
		}
		return window.getSelection().toString();
	}

	async capturarTextoNotaInteira() {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile) return '';
		return this.app.vault.cachedRead(activeFile);
	}

	limparMarkdown(texto) {
		texto = texto.replace(/```[\s\S]*?```/g, ' [bloco de código aqui] ');
		texto = texto.replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1');
		texto = texto.replace(/(?:https?|ftp):\/\/[\n\S]+/g, '');
		texto = texto.replace(/[\(\)]/g, ', ');
		texto = texto.replace(/[#*`_~>]/g, '');
		return texto.replace(/\s+/g, ' ').trim();
	}

	async solicitarPiperLocal(texto) {
		try {
			const resposta = await fetch(`http://${this.settings.ipServidor}:3000/tts`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ texto })
			});

			if (!resposta.ok) {
				throw new Error('Falha na comunicação com o servidor TTS.');
			}

			const blob = await resposta.blob();
			return URL.createObjectURL(blob);
		} catch (erro) {
			console.error('Erro de conexão:', erro);
			new Notice('Erro de conexão com o servidor Piper local.');
			throw erro;
		}
	}

	async alimentarBufferMobile() {
		if (this.carregandoBuffer) return;
		this.carregandoBuffer = true;

		while (this.filaTextosMobile.length > 0 && this.tocandoMobile) {
			const frase = this.filaTextosMobile.shift();

			try {
				const audioUrl = await this.solicitarPiperLocal(frase);

				if (!this.tocandoMobile) {
					URL.revokeObjectURL(audioUrl);
					break;
				}

				this.bufferUrlsMobile.push(audioUrl);

				if (!this.audioAtualMobile) {
					this.consumirBufferMobile();
				}
			} catch (erro) {
				console.error('Erro no pré-carregamento:', erro);
			}
		}

		this.carregandoBuffer = false;
	}

	async consumirBufferMobile() {
		if (!this.tocandoMobile) return;

		if (this.bufferUrlsMobile.length === 0) {
			this.audioAtualMobile = null;
			if (this.filaTextosMobile.length === 0 && !this.carregandoBuffer) {
				this.tocandoMobile = false;
			}
			return;
		}

		const audioUrl = this.bufferUrlsMobile.shift();
		this.audioAtualMobile = new Audio(audioUrl);

		this.audioAtualMobile.onended = () => {
			URL.revokeObjectURL(audioUrl);
			this.audioAtualMobile = null;
			this.consumirBufferMobile();
		};

		try {
			await this.audioAtualMobile.play();
		} catch (erro) {
			console.error('Erro ao reproduzir trecho:', erro);
			this.consumirBufferMobile();
		}
	}

	lerTextoMobile(texto) {
		const textoProtegido = texto
			.replace(/(\d)\.(\d)/g, '$1§§$2')
			.replace(/([A-Z])\.([A-Z])/g, '$1§§$2');
		const trechos = textoProtegido.match(/[^.!?]+[.!?]*/g) || [textoProtegido];
		const frases = trechos.map(t => t.replace(/§§/g, '.')).filter(t => t.trim().length > 0);
		this.filaTextosMobile = frases;
		this.bufferUrlsMobile = [];
		this.tocandoMobile = true;
		this.audioAtualMobile = null;
		this.alimentarBufferMobile();
	}

	lerTextoDesktop(texto) {
		const cp = require('child_process');
		this.parandoIntencionalmente = false;

		const piperProc = cp.spawn(this.settings.caminhoPiper, [
			'--model', this.settings.caminhoModelo,
			'--output_raw'
		]);

		const ffplayProc = cp.spawn('ffplay', [
			'-loglevel', 'quiet',
			'-f', 's16le',
			'-ar', '22050',
			'-ch_layout', 'mono',
			'-i', 'pipe:0',
			'-autoexit',
			'-nodisp'
		]);

		piperProc.stdout.pipe(ffplayProc.stdin);
		piperProc.stdin.write(texto);
		piperProc.stdin.end();

		this.processoAudio = ffplayProc;

		piperProc.on('error', (erro) => {
			if (!this.parandoIntencionalmente) {
				console.error('Erro ao iniciar Piper TTS:', erro);
				new Notice('Erro ao executar o Piper TTS.');
			}
		});

		ffplayProc.on('error', (erro) => {
			if (!this.parandoIntencionalmente) {
				console.error('Erro ao iniciar FFplay:', erro);
				new Notice('Erro ao executar o FFplay. Verifique se está no PATH do sistema.');
			}
		});

		ffplayProc.on('close', () => {
			if (this.processoAudio === ffplayProc) {
				this.processoAudio = null;
			}
		});
	}

	async lerTexto(texto) {
		this.pararLeitura();

		if (Platform.isMobile) {
			this.lerTextoMobile(texto);
			return;
		}

		if (Platform.isDesktopApp) {
			try {
				this.lerTextoDesktop(texto);
			} catch (erro) {
				console.error('Erro ao inicializar child_process para Piper TTS:', erro);
				new Notice('Erro ao executar o Piper TTS.');
			}
		}
	}

	pararLeituraMobile() {
		this.tocandoMobile = false;
		this.filaTextosMobile = [];

		for (const url of this.bufferUrlsMobile) {
			URL.revokeObjectURL(url);
		}
		this.bufferUrlsMobile = [];

		if (this.audioAtualMobile) {
			this.audioAtualMobile.pause();
			this.audioAtualMobile.currentTime = 0;
			this.audioAtualMobile = null;
		}
	}

	pararLeituraDesktop() {
		if (!this.processoAudio) return;

		this.parandoIntencionalmente = true;
		const cp = require('child_process');

		try {
			cp.execSync('taskkill /F /T /IM piper.exe', { stdio: 'ignore' });
		} catch (erro) {
			// Processo já encerrado
		}

		try {
			cp.execSync('taskkill /F /T /IM ffplay.exe', { stdio: 'ignore' });
		} catch (erro) {
			// Processo já encerrado
		}

		this.processoAudio = null;
	}

	pararLeitura() {
		if (Platform.isMobile) {
			this.pararLeituraMobile();
		}

		if (Platform.isDesktopApp) {
			this.pararLeituraDesktop();
		}
	}
};
