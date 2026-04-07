class BankApp {
    constructor(config) {
        this.apiUrl = config.apiUrl;
        this.bankName = config.bankName;
        this.transferId = null; // Store current transfer session

        this.elements = {
            msisdnInput: document.getElementById('msisdnInput'),
            btnConsult: document.getElementById('btnConsult'),
            balanceView: document.getElementById('balanceView'),
            balanceText: document.getElementById('balanceText'),
            accountText: document.getElementById('accountText'),
            payerName: document.getElementById('payerName'),
            
            // Step 1: Initiate (Lookup)
            lookupSection: document.getElementById('lookupSection'),
            destMsisdn: document.getElementById('destMsisdn'),
            amount: document.getElementById('amount'),
            btnLookup: document.getElementById('btnLookup'),
            
            // Step 2: Confirm Party (Agreement)
            quoteSection: document.getElementById('quoteSection'),
            recipientDisplayName: document.getElementById('recipientDisplayName'),
            btnQuote: document.getElementById('btnQuote'),
            
            // Step 3: Confirm Quote (Execution)
            confirmSection: document.getElementById('confirmSection'),
            quoteDetails: document.getElementById('quoteDetails'),
            btnSend: document.getElementById('btnSend'),
            
            status: document.getElementById('status'),
            btnLogout: document.getElementById('btnLogout'),
            lookupView: document.getElementById('lookupView')
        };
        this.init();
    }

    init() {
        this.elements.btnConsult.addEventListener('click', () => this.fetchAccount());
        this.elements.btnLookup.addEventListener('click', () => this.doInitiate());
        this.elements.btnQuote.addEventListener('click', () => this.doConfirmParty());
        this.elements.btnSend.addEventListener('click', () => this.doConfirmQuote());
        
        if (this.elements.btnLogout) {
            this.elements.btnLogout.addEventListener('click', () => this.logout());
        }

        // Check for existing session
        const savedMsisdn = localStorage.getItem(`session_${this.bankName}`);
        if (savedMsisdn) {
            this.elements.msisdnInput.value = savedMsisdn;
            this.fetchAccount();
        }
    }

    async fetchAccount() {
        const msisdn = this.elements.msisdnInput.value;
        if (!msisdn) return this.showError("Introduza o seu MSISDN.");
        
        try {
            const response = await fetch(`${this.apiUrl}/accounts/${msisdn}`);
            if (!response.ok) throw new Error("Conta não encontrada.");
            const data = await response.json();
            
            // Save session
            localStorage.setItem(`session_${this.bankName}`, msisdn);
            
            this.updateBalanceUI(data);
            this.updateSessionUI(true);
            this.elements.lookupSection.style.display = 'block';
        } catch (err) { this.showError(err.message); }
    }

    logout() {
        localStorage.removeItem(`session_${this.bankName}`);
        this.updateSessionUI(false);
        this.resetWizard();
        this.elements.balanceView.style.display = 'none';
        this.elements.msisdnInput.value = "";
        this.showSuccess("Sessão terminada.");
    }

    updateSessionUI(isLoggedIn) {
        if (this.elements.lookupView) {
            this.elements.lookupView.style.display = isLoggedIn ? 'none' : 'block';
        }
        if (this.elements.btnLogout) {
            this.elements.btnLogout.style.display = isLoggedIn ? 'block' : 'none';
        }
    }

    /**
     * Passo 1: Iniciar Transferência (Discovery)
     */
    async doInitiate() {
        const fromMsisdn = this.elements.msisdnInput.value;
        const toMsisdn = this.elements.destMsisdn.value;
        const amount = this.elements.amount.value;

        if (!toMsisdn || !amount) return this.showError("Preencha o destino e o montante.");

        const payload = {
            fromMsisdn: fromMsisdn,
            toMsisdn: toMsisdn,
            amount: amount,
            currency: "CVE"
        };

        this.setLoading(this.elements.btnLookup, true);
        try {
            const response = await fetch(`${this.apiUrl}/api/transfer/initiate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (!response.ok) throw new Error("Erro ao iniciar transferência no Hub.");
            
            const data = await response.json();
            this.transferId = data.transferId;
            this.elements.recipientDisplayName.innerText = data.party.name;
            this.elements.quoteSection.style.display = 'block';
            this.showSuccess("Beneficiário identificado pelo Hub.");
        } catch (err) { this.showError(err.message); }
        finally { this.setLoading(this.elements.btnLookup, false); }
    }

    /**
     * Passo 2: Confirmar Destinatário (Agreement)
     */
    async doConfirmParty() {
        if (!this.transferId) return;

        this.setLoading(this.elements.btnQuote, true);
        try {
            const response = await fetch(`${this.apiUrl}/api/transfer/${this.transferId}/confirm-party`, {
                method: 'PUT'
            });
            if (!response.ok) throw new Error("Cotação negada ou erro no Step 2.");
            
            const data = await response.json();
            const quote = data.quote;
            this.elements.quoteDetails.innerHTML = `
                <p>Valor Envio: <b>${quote.transferAmount} ${quote.transferAmountCurrency}</b></p>
                <p>Taxas FSP: <b>${quote.payeeFspFee} ${quote.payeeFspFeeCurrency}</b></p>
                <p>Expira em: <b>${new Date(quote.expiration).toLocaleTimeString()}</b></p>
            `;
            this.elements.confirmSection.style.display = 'block';
            this.showSuccess("Cotação processada com sucesso.");
        } catch (err) { this.showError(err.message); }
        finally { this.setLoading(this.elements.btnQuote, false); }
    }

    /**
     * Passo 3: Confirmar Cotação (Execution)
     */
    async doConfirmQuote() {
        if (!this.transferId) return;

        this.setLoading(this.elements.btnSend, true);
        try {
            const response = await fetch(`${this.apiUrl}/api/transfer/${this.transferId}/confirm-quote`, {
                method: 'PUT'
            });
            if (!response.ok) throw new Error("Transferência falhou na liquidação.");
            
            this.showSuccess("Sucesso! Dinheiro enviado e recebido no destino.");
            this.resetWizard();
            this.fetchAccount(); // Refresh balance
        } catch (err) { this.showError(err.message); }
        finally { this.setLoading(this.elements.btnSend, false); }
    }

    resetWizard() {
        this.elements.quoteSection.style.display = 'none';
        this.elements.confirmSection.style.display = 'none';
        this.transferId = null;
    }

    updateBalanceUI(data) {
        this.elements.balanceView.style.display = 'block';
        this.elements.balanceText.innerText = `${data.balance.toLocaleString('pt-PT')} ${data.currency}`;
        this.elements.accountText.innerText = `ID: ${data.accountNumber}`;
        this.elements.payerName.innerText = data.displayName;
    }

    showError(msg) {
        this.elements.status.className = 'status-error';
        this.elements.status.innerText = msg;
    }

    showSuccess(msg) {
        this.elements.status.className = 'status-success';
        this.elements.status.innerText = msg;
    }

    setLoading(btn, isLoading) {
        if (isLoading) {
            if (!btn.dataset.original) {
                btn.dataset.original = btn.innerText;
            }
            btn.innerText = "Processando...";
            btn.classList.add('loading');
            btn.disabled = true;
        } else {
            btn.innerText = btn.dataset.original || btn.innerText;
            btn.classList.remove('loading');
            btn.disabled = false;
        }
    }
}
