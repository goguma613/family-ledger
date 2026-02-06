/**
 * api.js
 * 서버 통신(Fetch)을 전담하는 모듈
 */
export const API = {
    // 기본 Fetch 래퍼
    async request(url, options = {}) {
        try {
            const res = await fetch(url, options);
            if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
            return await res.json();
        } catch (e) {
            console.error("API Error:", e);
            return { success: false, error: e.message };
        }
    },

    // 데이터 로드
    async loadLedger(year, month) {
        const params = new URLSearchParams({
            year: year,
            month: String(month).padStart(2, '0')
        });
        return await this.request(`api/load_ledger.php?${params}`);
    },

    // 데이터 저장
    async saveLedger(year, month, data, sections) {
        return await this.request('api/save_ledger.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                year: String(year),
                month: String(month).padStart(2, '0'),
                data,
                sections
            })
        });
    },

    // 연도 목록 가져오기
    async getYears() {
        return await this.request('api/get_years.php');
    },

    // 백업 생성
    async backupMonth(year, month) {
        return await this.request('api/backup_ledger.php', {
            method: 'POST',
            body: JSON.stringify({
                year: String(year),
                month: String(month).padStart(2, '0')
            })
        });
    },

    // 전체 백업 (ZIP)
    async backupAll() {
        return await this.request('api/backup_all.php', { method: 'POST' });
    },

    // 백업 목록 조회
    async listBackups(year, month) {
        return await this.request('api/list_backups.php', {
            method: 'POST',
            body: JSON.stringify({
                year: String(year),
                month: String(month).padStart(2, '0')
            })
        });
    },

    // 설정 가져오기
    async getSettings() {
        return await this.request('api/settings_get.php');
    },

    // 설정 저장하기
    async saveSettings(settings) {
        return await this.request('api/settings_set.php', {
            method: 'POST',
            body: JSON.stringify(settings)
        });
    },

    // 오래된 백업 정리
    async cleanupBackups() {
        return await this.request('api/cleanup_backups.php', { method: 'POST' });
    },

    // [추가됨] 서버 파일 목록 조회
    async listServerFiles() {
        return await this.request('api/list_files.php');
    },

    // [추가됨] 서버 파일 삭제
    async deleteServerFile(year, month) {
        return await this.request('api/delete_file.php', {
            method: 'POST',
            body: JSON.stringify({
                year: String(year),
                month: String(month).padStart(2, '0')
            })
        });
    },
    
    // [추가] 백업 파일 내용 읽어오기
    async loadBackupContent(filename) {
        return await this.request('api/load_backup.php', {
            method: 'POST',
            body: JSON.stringify({ filename })
        });
    }
};