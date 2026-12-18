/**
 * newsaan-clipsite: メインJavaScriptロジック (JAMstack & ページネーション & ゲームフィルタ対応版)
 */

document.addEventListener('DOMContentLoaded', () => {
    // --- DOM要素の取得 ---
    const clipsGrid = document.getElementById('clips-grid');
    const resultsCount = document.getElementById('results-count');
    const totalCountBadge = document.getElementById('total-count-badge');
    const dataUpdatedAt = document.getElementById('data-updated-at');
    
    // フィルター系DOM要素
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search-btn');
    const logicAndInput = document.getElementById('logic-and');
    const logicOrInput = document.getElementById('logic-or');
    const gameSelect = document.getElementById('game-select');
    const dateStartInput = document.getElementById('date-start');
    const dateEndInput = document.getElementById('date-end');
    const sortSelect = document.getElementById('sort-select');
    const resetFiltersBtn = document.getElementById('reset-filters-btn');
    const shareUrlBtn = document.getElementById('share-url-btn');
    
    // ページネーション系DOM要素
    const paginationContainer = document.querySelector('.pagination-container');
    const prevPageBtn = document.getElementById('prev-page-btn');
    const nextPageBtn = document.getElementById('next-page-btn');
    const pageNumbersContainer = document.getElementById('page-numbers');
    const pageJumpInput = document.getElementById('page-jump-input');
    const pageJumpBtn = document.getElementById('page-jump-btn');
    const pageJumpUnit = document.querySelector('.page-jump-unit');

    // モーダル系DOM要素
    const videoModal = document.getElementById('video-modal');
    const modalTitle = document.getElementById('modal-title');
    const modalGame = document.getElementById('modal-game');
    const modalViews = document.getElementById('modal-views');
    const modalDate = document.getElementById('modal-date');
    const modalVideoWrapper = document.querySelector('.modal-video-wrapper');
    const modalCloseBtn = document.querySelector('.modal-close-btn');
    const modalOverlay = document.querySelector('.modal-overlay');
    
    const viewGridBtn = document.getElementById('view-grid-btn');
    const viewListBtn = document.getElementById('view-list-btn');
    const clipsListHeader = document.getElementById('clips-list-header');

    // --- アプリケーションの状態管理 (State) ---
    let allClips = [];       // JSONからロードした全クリップデータを保持
    let filteredClips = [];  // 検索・フィルター・ソートを適用した結果のクリップデータを保持
    
    let currentPage = 1;     // 現在の表示ページ (1からスタート)
    const itemsPerPage = 100; // 1ページあたりの表示件数 (仕様：100件単位)
    let currentView = 'grid'; // 'grid' または 'list' (表示形式)

    const filterState = {
        searchQuery: '',
        logic: 'AND',        // 'AND' または 'OR' (複数キーワード検索時の挙動)
        gameCategory: 'all', // ゲームカテゴリの絞り込み値 ('all' または ゲーム名)
        dateStart: '',       // YYYY-MM-DD
        dateEnd: '',         // YYYY-MM-DD
        sortBy: 'views-desc' // デフォルトは閲覧数の多い順
    };

    /**
     * URLクエリパラメータから検索条件およびページ番号をパースし、UIと内部状態(State)に反映
     */
    function readStateFromURL() {
        const params = new URLSearchParams(window.location.search);

        const q = params.get('q') || '';
        const logic = (params.get('logic') || 'AND').toUpperCase();
        const game = params.get('game') || 'all';
        const start = params.get('start') || '';
        const end = params.get('end') || '';
        const sort = params.get('sort') || 'views-desc';
        const page = parseInt(params.get('page'), 10) || 1;

        // 内部状態(filterState, currentPage)へ反映
        filterState.searchQuery = q;
        filterState.logic = (logic === 'OR') ? 'OR' : 'AND';
        filterState.gameCategory = game;
        filterState.dateStart = start;
        filterState.dateEnd = end;
        filterState.sortBy = sort;
        currentPage = page > 0 ? page : 1;

        // フォームUI要素への反映
        if (searchInput) searchInput.value = q;
        if (clearSearchBtn) clearSearchBtn.style.display = q.length > 0 ? 'block' : 'none';

        if (filterState.logic === 'OR') {
            if (logicOrInput) logicOrInput.checked = true;
        } else {
            if (logicAndInput) logicAndInput.checked = true;
        }

        if (gameSelect) {
            const hasOption = Array.from(gameSelect.options).some(opt => opt.value === game);
            if (hasOption) {
                gameSelect.value = game;
            } else if (game === 'all') {
                gameSelect.value = 'all';
            }
        }

        if (dateStartInput) dateStartInput.value = start;
        if (dateEndInput) dateEndInput.value = end;
        if (sortSelect) sortSelect.value = sort;
    }

    /**
     * 現在の検索条件・ページ状態からURLクエリパラメータを生成しアドレスバーを更新
     */
    function updateURLFromState() {
        const params = new URLSearchParams();

        if (filterState.searchQuery.trim() !== '') {
            params.set('q', filterState.searchQuery.trim());
        }
        if (filterState.logic === 'OR') {
            params.set('logic', 'OR');
        }
        if (filterState.gameCategory !== 'all') {
            params.set('game', filterState.gameCategory);
        }
        if (filterState.dateStart !== '') {
            params.set('start', filterState.dateStart);
        }
        if (filterState.dateEnd !== '') {
            params.set('end', filterState.dateEnd);
        }
        if (filterState.sortBy !== 'views-desc') {
            params.set('sort', filterState.sortBy);
        }
        if (currentPage > 1) {
            params.set('page', currentPage.toString());
        }

        // 誕生日プレビュー用パラメータがURLに付与されている場合は維持する
        const currentParams = new URLSearchParams(window.location.search);
        if (currentParams.has('birthday')) {
            params.set('birthday', currentParams.get('birthday'));
        }
        if (currentParams.has('year')) {
            params.set('year', currentParams.get('year'));
        }

        const queryString = params.toString();
        const newUrl = queryString ? `${window.location.pathname}?${queryString}` : window.location.pathname;

        if (window.location.pathname + window.location.search !== newUrl) {
            try {
                history.replaceState(null, '', newUrl);
            } catch (err) {
                console.warn('newsaan-clipsite: history.replaceState によるURLの更新が制限されています:', err);
            }
        }
    }

    /**
     * 様々なブラウザ・プロトコル環境(http, https, file://)で確実にテキストをコピーする関数
     */
    async function copyTextToClipboard(text) {
        // A. Modern Navigator Clipboard API
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch (err) {
                console.warn('navigator.clipboard.writeText に失敗したためフォールバックを実行します:', err);
            }
        }

        // B. Classical document.execCommand('copy') フォールバック
        try {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.top = '0';
            textarea.style.left = '-9999px';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.focus();
            textarea.select();
            const successful = document.execCommand('copy');
            document.body.removeChild(textarea);
            if (successful) return true;
        } catch (err) {
            console.warn('execCommand copy に失敗しました:', err);
        }

        // C. 最終フォールバック: ユーザー手動コピー用 Prompt ダイアログ
        const userSelection = prompt('以下のURLをコピーして共有してください:', text);
        return userSelection !== null;
    }

    /**
     * 1. 閲覧数の表示用フォーマット変換関数
     * (例: 45200 -> "4.5万", 8500 -> "8,500")
     */
    function formatViews(views) {
        if (views >= 10000) {
            return `${(views / 10000).toFixed(1)}万`;
        }
        return views.toLocaleString();
    }

    /**
     * 2. 日付の表示用フォーマット変換関数
     * (ISO形式 -> "YYYY/MM/DD")
     */
    function formatDate(dateString) {
        const date = new Date(dateString);
        const yyyy = date.getFullYear();
        const mm = String(date.getMonth() + 1).padStart(2, '0');
        const dd = String(date.getDate()).padStart(2, '0');
        return `${yyyy}/${mm}/${dd}`;
    }

    /**
     * 3. データ更新日時の日本語フォーマット変換関数
     * (例: "2026-05-29 01:09:22" -> "2026年05月29日 01時09分 時点")
     */
    function formatUpdatedAt(dateStr) {
        if (!dateStr) return '--';
        
        // "YYYY-MM-DD HH:mm:ss" を分割して整形
        const parts = dateStr.split(/[- :]/);
        if (parts.length >= 5) {
            return `${parts[0]}年${parts[1]}月${parts[2]}日 ${parts[3]}時${parts[4]}分 時点`;
        }
        return dateStr;
    }

    /**
     * 4. クリップカード単体のHTML要素生成
     */
    function createClipCard(clip) {
        const card = document.createElement('div');
        card.className = 'clip-card';
        card.dataset.id = clip.id;

        card.innerHTML = `
            <div class="clip-thumb">
                <img src="${clip.thumbnail_url}" alt="${clip.title}" loading="lazy">
                <div class="clip-meta-overlay">
                    <span class="clip-views">
                        <i data-lucide="eye"></i>
                        <span>${formatViews(clip.view_count)} views</span>
                    </span>
                    <span class="clip-duration">${clip.duration}</span>
                </div>
                <div class="play-overlay">
                    <div class="play-icon-bg">
                        <i data-lucide="play"></i>
                    </div>
                </div>
            </div>
            <div class="clip-info">
                <h3 class="clip-title" title="${clip.title}">${clip.title}</h3>
                <div class="clip-creator-info" title="クリップ作成者">
                    <i data-lucide="user"></i>
                    <span class="clip-creator">${clip.creator_name || "Unknown"}</span>
                </div>
                <div class="clip-sub-info">
                    <span class="clip-game">${clip.game_name}</span>
                    <span class="clip-date">${formatDate(clip.created_at)}</span>
                </div>
            </div>
        `;

        // カード内の新しく追加されたLucideアイコンをレンダリング
        lucide.createIcons({ node: card });

        // カードクリック時に動画モーダルを開くイベントを設定
        card.addEventListener('click', () => {
            openVideoModal(clip);
        });

        return card;
    }

    /**
     * 5. クリップ一覧のレンダリング処理
     */
    function renderClips(clips) {
        // グリッドを空にする
        clipsGrid.innerHTML = '';

        if (!clips || clips.length === 0) {
            // クリップが1件もない場合の表示
            clipsGrid.innerHTML = `
                <div class="empty-state">
                    <i data-lucide="alert-circle" style="width: 48px; height: 48px; color: var(--color-text-secondary); margin-bottom: 12px;"></i>
                    <p>該当するクリップが見つかりませんでした。</p>
                </div>
            `;
            lucide.createIcons({ node: clipsGrid });
            return;
        }

        // クリップカードを生成してグリッドに追加
        clips.forEach(clip => {
            const card = createClipCard(clip);
            clipsGrid.appendChild(card);
        });
    }

    /**
     * 6. ページングの処理 & 描画更新 (Pagination Engine)
     */
    function paginateAndRender(shouldUpdateURL = true) {
        const totalItems = filteredClips.length;
        const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;

        // 範囲外のページ指定を防ぐ
        if (currentPage < 1) currentPage = 1;
        if (currentPage > totalPages) currentPage = totalPages;

        // 表示する範囲のインデックスを算出
        const startIndex = (currentPage - 1) * itemsPerPage;
        const endIndex = Math.min(startIndex + itemsPerPage, totalItems);

        // 該当ページ分のクリップをスライス取得して描画
        const pageClips = filteredClips.slice(startIndex, endIndex);
        renderClips(pageClips);

        // --- ページネーションコントロールのUI更新 ---
        
        // フィルター適用状況に応じて件数バッジのテキストを動的に更新 (Issue #38)
        const isFiltered = filterState.searchQuery.trim() !== '' || 
                           filterState.gameCategory !== 'all' || 
                           filterState.dateStart !== '' || 
                           filterState.dateEnd !== '';

        if (isFiltered) {
            totalCountBadge.textContent = `${totalItems.toLocaleString()}本のクリップ (全${allClips.length.toLocaleString()}本中)`;
        } else {
            totalCountBadge.textContent = `${allClips.length.toLocaleString()}本のクリップ`;
        }

        // ページ件数情報バッジを更新 (シンプルにページ表示のみに変更)
        resultsCount.textContent = `ページ ${currentPage}/${totalPages}`;

        // ページジャンプUIの最大値とラベルを動的更新 (Issue #39)
        if (pageJumpInput) {
            pageJumpInput.max = totalPages;
            pageJumpInput.value = currentPage;
        }
        if (pageJumpUnit) {
            pageJumpUnit.textContent = `/ ${totalPages} ページ`;
        }

        // 前へ / 次へ ボタンの無効化・有効化制御
        prevPageBtn.disabled = (currentPage === 1);
        nextPageBtn.disabled = (currentPage === totalPages);

        // ページ番号ボタンリストの動的生成 (現在ページの前後1ページと、最初/最後を表示し、間を "..." で省略)
        pageNumbersContainer.innerHTML = '';
        
        // ページネーションの表示範囲 (range) を画面幅に応じて動的に切り替え (スマホは極力スッキリさせる)
        const isMobile = window.innerWidth <= 480;
        const range = isMobile ? 0 : 1; // スマホ表示時は現在ページの左右表示を0個にして、ボタンのあふれを防ぐ
        let pagesToShow = [];
        
        // 常に最初のページは表示
        pagesToShow.push(1);
        
        // 現在ページの前後を表示対象に追加
        for (let i = currentPage - range; i <= currentPage + range; i++) {
            if (i > 1 && i < totalPages) {
                pagesToShow.push(i);
            }
        }
        
        // 常に最後のページを表示対象に追加
        if (totalPages > 1) {
            pagesToShow.push(totalPages);
        }
        
        // 重複を除外して昇順にソート
        pagesToShow = [...new Set(pagesToShow)].sort((a, b) => a - b);
        
        let prevPage = 0;
        pagesToShow.forEach(page => {
            // 前の表示ページとの間にギャップがある場合、"..." (省略記号) を挿入
            if (prevPage > 0 && page - prevPage > 1) {
                const ellipsis = document.createElement('span');
                ellipsis.className = 'pagination-ellipsis';
                ellipsis.textContent = '...';
                pageNumbersContainer.appendChild(ellipsis);
            }
            
            const pageButton = document.createElement('button');
            pageButton.className = `btn-page-number ${page === currentPage ? 'active' : ''}`;
            pageButton.textContent = page;
            
            // ページ番号クリック時のイベント
            pageButton.addEventListener('click', () => {
                currentPage = page;
                paginateAndRender();
                // ページ上部にスムーズスクロール
                clipsGrid.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
            
            pageNumbersContainer.appendChild(pageButton);
            prevPage = page;
        });

        // コンテンツが多くて複数ページになる場合のみ、コントロールパネルを表示
        if (totalPages > 1) {
            paginationContainer.style.display = 'flex';
        } else {
            paginationContainer.style.display = 'none';
        }

        // リストヘッダーの表示状態を更新
        updateListHeaderVisibility();

        // ページネーション部分のLucideアイコンを再ロード
        lucide.createIcons({ node: paginationContainer });

        // URLパラメータの同期
        if (shouldUpdateURL) {
            updateURLFromState();
        }
    }

    /**
     * 7. 検索・フィルター・ソートロジックの適用 (Core Engine)
     */
    function applyFiltersAndSort(resetPage = true, shouldUpdateURL = true) {
        let tempClips = [...allClips];

        // --- A. キーワード検索 (AND / OR 対応) ---
        if (filterState.searchQuery.trim() !== '') {
            const keywords = filterState.searchQuery
                .toLowerCase()
                .split(/[\s　]+/)
                .filter(k => k !== '');

            if (keywords.length > 0) {
                tempClips = tempClips.filter(clip => {
                    const title = clip.title.toLowerCase();
                    const game = clip.game_name.toLowerCase();

                    if (filterState.logic === 'AND') {
                        return keywords.every(kw => title.includes(kw) || game.includes(kw));
                    } else {
                        return keywords.some(kw => title.includes(kw) || game.includes(kw));
                    }
                });
            }
        }

        // --- B. ゲームカテゴリによる絞り込み (単一選択) ---
        if (filterState.gameCategory !== 'all') {
            tempClips = tempClips.filter(clip => clip.game_name === filterState.gameCategory);
        }

        // --- C. 日付指定フィルター (期間検索) ---
        if (filterState.dateStart !== '') {
            const startDate = new Date(filterState.dateStart + 'T00:00:00');
            tempClips = tempClips.filter(clip => {
                const clipDate = new Date(clip.created_at);
                return clipDate >= startDate;
            });
        }
        if (filterState.dateEnd !== '') {
            const endDate = new Date(filterState.dateEnd + 'T23:59:59');
            tempClips = tempClips.filter(clip => {
                const clipDate = new Date(clip.created_at);
                return clipDate <= endDate;
            });
        }

        // --- D. ソート処理 ---
        tempClips.sort((a, b) => {
            switch (filterState.sortBy) {
                case 'views-desc':
                    return b.view_count - a.view_count;
                case 'views-asc':
                    return a.view_count - b.view_count;
                case 'date-desc':
                    return new Date(b.created_at) - new Date(a.created_at);
                case 'date-asc':
                    return new Date(a.created_at) - new Date(b.created_at);
                default:
                    return 0;
            }
        });

        // 適用結果を状態変数に反映
        filteredClips = tempClips;
        
        // 絞り込み条件が変わった場合は1ページ目に戻す (URLからの復元時はリセットしない)
        if (resetPage) {
            currentPage = 1;
        }
        paginateAndRender(shouldUpdateURL);
    }

    /**
     * 8. 全データからユニークなゲーム名を抽出し、ゲームカテゴリセレクトを動的生成
     */
    function populateGameFilter() {
        // 重複を除外したゲーム名リストを生成してソート
        const uniqueGames = [...new Set(allClips.map(clip => clip.game_name))]
            .filter(game => game && game !== 'Unknown')
            .sort();

        // 最初のデフォルトオプションを残して、他をクリア
        gameSelect.innerHTML = '<option value="all">すべてのゲーム (デフォルト)</option>';

        uniqueGames.forEach(game => {
            const option = document.createElement('option');
            option.value = game;
            option.textContent = game;
            gameSelect.appendChild(option);
        });

        // 状態(filterState.gameCategory)に合わせたゲーム選択肢の反映
        const hasOption = Array.from(gameSelect.options).some(opt => opt.value === filterState.gameCategory);
        if (hasOption) {
            gameSelect.value = filterState.gameCategory;
        } else {
            filterState.gameCategory = 'all';
            gameSelect.value = 'all';
        }
    }

    /**
     * 9. 静的JSONファイルからデータをロードする処理 (JAMstack移行)
     */
    async function loadClipsJson() {
        const jsonPath = './data/clips.json';

        try {
            const response = await fetch(jsonPath);
            
            if (!response.ok) {
                throw new Error(`JSONロード失敗: HTTP ${response.status}`);
            }

            const data = await response.json();
            
            if (!data.clips) {
                throw new Error('JSONのデータ構造が正しくありません。');
            }

            // メタデータから総件数と更新日時を画面に反映 ("nn本のクリップ" 表記)
            totalCountBadge.textContent = `${data.total_count.toLocaleString()}本のクリップ`;
            dataUpdatedAt.textContent = `データ更新日時: ${formatUpdatedAt(data.updated_at)}`;

            // 全クリップ配列を取得
            allClips = data.clips;

            // ゲーム選択肢をデータから自動構築
            populateGameFilter();

            // URLクエリから検索状態およびページ番号を復元
            readStateFromURL();

            // 復元された条件で検索・フィルタリングを適用 (ページを1に戻さずに描画)
            applyFiltersAndSort(false, true);

        } catch (error) {
            console.warn('newsaan-clipsite: 静的JSONのフェッチに失敗したため、ローカル用ダミーデータをフォールバック表示します:', error);
            
            // ローカル閲覧・検証用のダミーデータ (Mock Data)
            const mockData = {
                total_count: 5,
                updated_at: '2026-09-02 12:00:00',
                clips: [
                    {
                        id: 'mock-1',
                        title: '【Apex】激闘のラスト1パーティ！クラッチ勝利シーン',
                        game_name: 'Apex Legends',
                        view_count: 45200,
                        duration: '0:45',
                        creator_name: 'newsaan_fan',
                        created_at: '2026-08-20T18:30:00Z',
                        thumbnail_url: 'img/new1.png',
                        clip_slug: 'ApexClutchVictory'
                    },
                    {
                        id: 'mock-2',
                        title: '【VALORANT】エース達成！奇跡のワンタップ集',
                        game_name: 'VALORANT',
                        view_count: 12800,
                        duration: '0:30',
                        creator_name: 'newsaan_clip_maker',
                        created_at: '2026-08-15T14:20:00Z',
                        thumbnail_url: 'img/new1.png',
                        clip_slug: 'ValorantAceHighlight'
                    },
                    {
                        id: 'mock-3',
                        title: '【雑談】ストッキング被って配信スタートするニュゥさん',
                        game_name: 'Just Chatting',
                        view_count: 98500,
                        duration: '1:00',
                        creator_name: 'newsaan_official',
                        created_at: '2026-08-10T21:00:00Z',
                        thumbnail_url: 'img/new1.png',
                        clip_slug: 'JustChattingPantyhose'
                    },
                    {
                        id: 'mock-4',
                        title: '【Street Fighter 6】ジャストパリィからの逆転フルコンボ',
                        game_name: 'Street Fighter 6',
                        view_count: 8500,
                        duration: '0:25',
                        creator_name: 'gamer_clip',
                        created_at: '2026-07-25T11:15:00Z',
                        thumbnail_url: 'img/new1.png',
                        clip_slug: 'SF6JustParry'
                    },
                    {
                        id: 'mock-5',
                        title: '【Minecraft】ダイヤ爆掘り中にマグマへ落ちる珍プレー',
                        game_name: 'Minecraft',
                        view_count: 32000,
                        duration: '0:40',
                        creator_name: 'funny_moments',
                        created_at: '2026-07-01T09:00:00Z',
                        thumbnail_url: 'img/new1.png',
                        clip_slug: 'MinecraftLavaFail'
                    }
                ]
            };

            totalCountBadge.textContent = `${mockData.total_count.toLocaleString()}本のクリップ (ダミーデータ表示中)`;
            dataUpdatedAt.textContent = `データ更新日時: ${formatUpdatedAt(mockData.updated_at)}`;
            allClips = mockData.clips;

            // ゲーム選択肢をダミーデータから構築
            populateGameFilter();

            // URLクエリから検索状態を復元
            readStateFromURL();

            // フィルタ適用
            applyFiltersAndSort(false, true);
        }
    }

    /**
     * 10. 動画埋め込みモーダルプレイヤーを開く処理
     */
    function openVideoModal(clip) {
        modalTitle.textContent = clip.title;
        modalGame.innerHTML = `<i data-lucide="gamepad-2"></i> <span>${clip.game_name}</span>`;
        modalViews.innerHTML = `<i data-lucide="eye"></i> <span>${formatViews(clip.view_count)} views</span>`;
        modalDate.innerHTML = `<i data-lucide="calendar"></i> <span>${formatDate(clip.created_at)}</span>`;
        
        const modalCreator = document.getElementById('modal-creator');
        if (modalCreator) {
            modalCreator.innerHTML = `<i data-lucide="user"></i> <span>作成者: ${clip.creator_name || "Unknown"}</span>`;
        }

        // 現在実行中のホストドメインを取得
        const currentHost = window.location.hostname || 'localhost';

        // Twitch クリップ埋め込み iframe の生成 (自動再生有効化)
        modalVideoWrapper.innerHTML = `
            <iframe
                src="https://clips.twitch.tv/embed?clip=${clip.clip_slug}&parent=${currentHost}&autoplay=true"
                height="100%"
                width="100%"
                allowfullscreen="true"
                loading="lazy">
            </iframe>
        `;

        // モーダルをアクティブにする
        videoModal.classList.add('active');
        videoModal.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden'; // 背面のスクロールを防止

        // モーダル内のアイコンをレンダリング
        lucide.createIcons({ node: videoModal });
    }

    /**
     * 11. 動画埋め込みモーダルプレイヤーを閉じる処理
     */
    function closeVideoModal() {
        videoModal.classList.remove('active');
        videoModal.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = ''; // スクロール防止を解除

        // iframeをクリアして動画の音声再生を完全に停止させる
        modalVideoWrapper.innerHTML = '';
    }

    // --- 12. イベントリスナーの登録 ---

    // 検索入力時のリアルタイムフィルタリング
    searchInput.addEventListener('input', (e) => {
        filterState.searchQuery = e.target.value;
        
        if (filterState.searchQuery.length > 0) {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }
        
        applyFiltersAndSort();
    });

    // 検索窓クリアボタンクリック時
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        filterState.searchQuery = '';
        clearSearchBtn.style.display = 'none';
        applyFiltersAndSort();
        searchInput.focus();
    });

    // 検索論理(AND/OR)切り替えラジオボタン
    const handleLogicChange = (e) => {
        if (e.target.checked) {
            filterState.logic = e.target.value;
            applyFiltersAndSort();
        }
    };
    logicAndInput.addEventListener('change', handleLogicChange);
    logicOrInput.addEventListener('change', handleLogicChange);

    // ゲームカテゴリセレクト変更時
    gameSelect.addEventListener('change', (e) => {
        filterState.gameCategory = e.target.value;
        applyFiltersAndSort();
    });

    // 日付指定（開始日・終了日）の変更時
    dateStartInput.addEventListener('change', (e) => {
        filterState.dateStart = e.target.value;
        applyFiltersAndSort();
    });
    dateEndInput.addEventListener('change', (e) => {
        filterState.dateEnd = e.target.value;
        applyFiltersAndSort();
    });

    // ソート順の変更時
    sortSelect.addEventListener('change', (e) => {
        filterState.sortBy = e.target.value;
        applyFiltersAndSort();
    });

    // ページネーション: 前へボタン
    prevPageBtn.addEventListener('click', () => {
        if (currentPage > 1) {
            currentPage--;
            paginateAndRender();
            clipsGrid.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });

    // ページネーション: 次へボタン
    nextPageBtn.addEventListener('click', () => {
        const totalPages = Math.ceil(filteredClips.length / itemsPerPage);
        if (currentPage < totalPages) {
            currentPage++;
            paginateAndRender();
            clipsGrid.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });

    // ページ指定ジャンプ（移動）機能のイベントリスナー (Issue #39)
    function handlePageJump() {
        if (!pageJumpInput) return;
        const targetPage = parseInt(pageJumpInput.value, 10);
        const totalPages = Math.ceil(filteredClips.length / itemsPerPage) || 1;

        if (targetPage >= 1 && targetPage <= totalPages) {
            currentPage = targetPage;
            paginateAndRender();
            clipsGrid.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
            alert(`1から${totalPages}の間のページ番号を入力してください。`);
            pageJumpInput.value = currentPage;
        }
    }

    if (pageJumpBtn) {
        pageJumpBtn.addEventListener('click', handlePageJump);
    }
    if (pageJumpInput) {
        pageJumpInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handlePageJump();
            }
        });
    }

    // フィルター条件のリセットボタンクリック時
    resetFiltersBtn.addEventListener('click', () => {
        // UIコントロールの値を初期化
        searchInput.value = '';
        clearSearchBtn.style.display = 'none';
        logicAndInput.checked = true; // ANDデフォルト
        gameSelect.value = 'all';     // ゲームフィルター初期化
        dateStartInput.value = '';
        dateEndInput.value = '';
        sortSelect.value = 'views-desc'; // 閲覧数デフォルト
        
        // 内部状態(State)のリセット
        filterState.searchQuery = '';
        filterState.logic = 'AND';
        filterState.gameCategory = 'all';
        filterState.dateStart = '';
        filterState.dateEnd = '';
        filterState.sortBy = 'views-desc';

        // フィルタリングの再適用 (URLもクリア)
        applyFiltersAndSort();
    });

    // 検索URLを共有・コピーボタンのクリック時
    if (shareUrlBtn) {
        shareUrlBtn.addEventListener('click', async () => {
            const currentUrl = window.location.href;
            const success = await copyTextToClipboard(currentUrl);

            if (success) {
                const originalHTML = shareUrlBtn.innerHTML;
                shareUrlBtn.innerHTML = `<i data-lucide="check"></i> <span>コピーしました！</span>`;
                lucide.createIcons({ node: shareUrlBtn });

                setTimeout(() => {
                    shareUrlBtn.innerHTML = originalHTML;
                    lucide.createIcons({ node: shareUrlBtn });
                }, 2000);
            }
        });
    }

    // ブラウザの戻る・進むボタン操作に対応 (popstate)
    window.addEventListener('popstate', () => {
        readStateFromURL();
        applyFiltersAndSort(false, false);
    });

    // モーダルのイベントリスナーの登録
    modalCloseBtn.addEventListener('click', closeVideoModal);
    modalOverlay.addEventListener('click', closeVideoModal);

    // キーボードの Esc キーでモーダルを閉じられるように設定
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && videoModal.classList.contains('active')) {
            closeVideoModal();
        }
    });



    /**
     * リスト表示時のヘッダー表示状態を切り替える関数
     */
    function updateListHeaderVisibility() {
        if (!clipsListHeader) return;
        // リスト表示かつ表示対象のクリップがある場合のみ表示
        if (currentView === 'list' && filteredClips.length > 0) {
            clipsListHeader.style.display = 'flex';
        } else {
            clipsListHeader.style.display = 'none';
        }
    }

    // --- 14. 表示形式切り替え機能 (グリッド/リスト) の実装 ---
    function setViewMode(mode) {
        currentView = mode;
        localStorage.setItem('viewMode', mode);
        
        if (mode === 'list') {
            clipsGrid.classList.add('list-view');
            viewListBtn.classList.add('active');
            viewGridBtn.classList.remove('active');
        } else {
            clipsGrid.classList.remove('list-view');
            viewGridBtn.classList.add('active');
            viewListBtn.classList.remove('active');
        }
        updateListHeaderVisibility();
    }

    viewGridBtn.addEventListener('click', () => setViewMode('grid'));
    viewListBtn.addEventListener('click', () => setViewMode('list'));

    // --- 15. 誕生日特別演出（毎年12月25日・日本時間JST限定） ---

    /**
     * 現在が誕生日演出の対象日（日本時間12月25日）またはプレビューモードかを判定する
     */
    function isBirthdayMode() {
        const params = new URLSearchParams(window.location.search);
        const previewFlag = (params.get('birthday') || '').toLowerCase();

        // URLパラメータによる明示的なON/OFF切り替え（12月25日以外での動作確認用）
        if (previewFlag === '1' || previewFlag === 'true') {
            return true;
        }
        if (previewFlag === '0' || previewFlag === 'false') {
            return false;
        }

        // 日本時間（Asia/Tokyo）での月・日を取得して判定
        try {
            const parts = new Intl.DateTimeFormat('ja-JP', {
                timeZone: 'Asia/Tokyo',
                month: 'numeric',
                day: 'numeric'
            }).formatToParts(new Date());
            const month = Number(parts.find(p => p.type === 'month')?.value);
            const day = Number(parts.find(p => p.type === 'day')?.value);
            return month === 12 && day === 25;
        } catch (err) {
            // Intl非対応環境向けのフォールバック（UTC+9計算）
            const nowUtc = Date.now();
            const jstDate = new Date(nowUtc + 9 * 60 * 60 * 1000);
            return (jstDate.getUTCMonth() + 1) === 12 && jstDate.getUTCDate() === 25;
        }
    }

    /**
     * 誕生日演出（ロゴのデコレーション＋紙吹雪Canvas＋お祝いボタン）を初期化する
     */
    function initBirthdayCelebration() {
        if (!isBirthdayMode()) {
            return;
        }

        // 1. サイト全体に誕生日モードを適用
        document.body.classList.add('is-birthday');

        // 2. ロゴのサブテキスト・ツールチップを誕生日特別仕様へ更新
        const headerLogo = document.querySelector('.header-logo');
        const logoIconContainer = document.querySelector('.logo-icon-container');
        const logoSubtext = document.getElementById('logo-subtext');
        const celebrateBtn = document.getElementById('birthday-celebrate-btn');
        const canvas = document.getElementById('birthday-confetti-canvas');

        if (logoSubtext) {
            logoSubtext.innerHTML = '🎂 Happy Birthday!<span class="birthday-subtext-extra"> ※パンスト着用中</span> 🎉';
        }
        if (headerLogo) {
            headerLogo.title = '🎂 Happy Birthday newsaan! (クリックでお祝い紙吹雪)';
        }
        if (celebrateBtn) {
            celebrateBtn.style.display = 'inline-flex';
        }

        // ロゴをぷるぷる弾ませるヘルパー関数
        function triggerLogoBounce() {
            if (!logoIconContainer) return;
            logoIconContainer.classList.remove('is-celebrating');
            // リフローを発生させてアニメーションを確実に再再生する
            void logoIconContainer.offsetWidth;
            logoIconContainer.classList.add('is-celebrating');
        }

        if (logoIconContainer) {
            logoIconContainer.addEventListener('animationend', () => {
                logoIconContainer.classList.remove('is-celebrating');
            });
        }

        // 3. Canvasによる軽量紙吹雪（コンフェッティ）エンジン
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const prefersReducedMotion = window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // サイトのパステルブルーに調和する華やかな誕生日カラーパレット
        const confettiColors = [
            '#fbc02d', // ゴールドイエロー
            '#ff6b9d', // バースデーピンク
            '#3a8cdb', // サイトメインブルー
            '#7cb8f7', // パステルブルー
            '#34d399', // ミントグリーン
            '#a78bfa', // ラベンダー
            '#fb923c'  // ウォームオレンジ
        ];

        let particles = [];
        let animationFrameId = null;
        let viewportWidth = window.innerWidth;
        let viewportHeight = window.innerHeight;

        // 高解像度ディスプレイ対応のキャンバスリサイズ処理
        function resizeCanvas() {
            viewportWidth = window.innerWidth;
            viewportHeight = window.innerHeight;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.floor(viewportWidth * dpr);
            canvas.height = Math.floor(viewportHeight * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);

        /**
         * 指定位置から紙吹雪パーティクルを生成して発射する
         */
        function spawnConfettiBurst(originX, originY, count, angleCenter, spread) {
            const shapes = ['rect', 'ribbon', 'circle', 'star'];
            const maxParticles = 320;

            for (let i = 0; i < count; i++) {
                if (particles.length >= maxParticles) {
                    particles.shift();
                }
                const angle = angleCenter + (Math.random() - 0.5) * spread;
                const speed = (6 + Math.random() * 11) * (viewportWidth < 768 ? 0.85 : 1);
                const shape = shapes[Math.floor(Math.random() * shapes.length)];

                particles.push({
                    x: originX + (Math.random() - 0.5) * 30,
                    y: originY + (Math.random() - 0.5) * 20,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed - (Math.random() * 2),
                    size: shape === 'ribbon' ? 10 + Math.random() * 6 : 6 + Math.random() * 6,
                    color: confettiColors[Math.floor(Math.random() * confettiColors.length)],
                    shape,
                    rotation: Math.random() * Math.PI * 2,
                    rotationSpeed: (Math.random() - 0.5) * 0.22,
                    tilt: Math.random() * Math.PI * 2,
                    tiltSpeed: 0.08 + Math.random() * 0.14,
                    gravity: 0.17 + Math.random() * 0.08,
                    drag: 0.985,
                    opacity: 1,
                    life: 0,
                    maxLife: 170 + Math.random() * 90
                });
            }

            if (!animationFrameId) {
                animationFrameId = requestAnimationFrame(renderConfettiLoop);
            }
        }

        /**
         * 星形パーティクルを描画する補助関数
         */
        function drawStar(context, radius) {
            const spikes = 5;
            const innerRadius = radius * 0.48;
            let rot = (Math.PI / 2) * 3;
            const step = Math.PI / spikes;

            context.beginPath();
            context.moveTo(0, -radius);
            for (let i = 0; i < spikes; i++) {
                context.lineTo(Math.cos(rot) * radius, Math.sin(rot) * radius);
                rot += step;
                context.lineTo(Math.cos(rot) * innerRadius, Math.sin(rot) * innerRadius);
                rot += step;
            }
            context.closePath();
            context.fill();
        }

        /**
         * 紙吹雪のアニメーションループ（全粒子終了後は自動停止してCPU負荷をゼロにする）
         */
        function renderConfettiLoop() {
            ctx.clearRect(0, 0, viewportWidth, viewportHeight);

            for (let i = particles.length - 1; i >= 0; i--) {
                const p = particles[i];
                p.life += 1;
                p.vx *= p.drag;
                p.vy = p.vy * p.drag + p.gravity;
                // 紙がひらひら揺れながら落ちる横揺れ表現
                p.x += p.vx + Math.sin(p.tilt) * 0.85;
                p.y += p.vy;
                p.rotation += p.rotationSpeed;
                p.tilt += p.tiltSpeed;

                // 寿命終盤で滑らかにフェードアウト
                const fadeStart = p.maxLife * 0.72;
                if (p.life > fadeStart) {
                    p.opacity = Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart));
                }

                // 画面下端を超えたか寿命が尽きた粒子を除去
                if (p.y > viewportHeight + 30 || p.life >= p.maxLife || p.opacity <= 0) {
                    particles.splice(i, 1);
                    continue;
                }

                ctx.save();
                ctx.globalAlpha = p.opacity;
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rotation);
                // 3D風にクルクル裏返る演出
                ctx.scale(1, Math.max(0.2, Math.abs(Math.cos(p.tilt))));
                ctx.fillStyle = p.color;

                if (p.shape === 'rect') {
                    ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
                } else if (p.shape === 'ribbon') {
                    ctx.fillRect(-p.size / 2, -p.size * 0.18, p.size, p.size * 0.36);
                } else if (p.shape === 'circle') {
                    ctx.beginPath();
                    ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    drawStar(ctx, p.size * 0.55);
                }

                ctx.restore();
            }

            if (particles.length > 0) {
                animationFrameId = requestAnimationFrame(renderConfettiLoop);
            } else {
                ctx.clearRect(0, 0, viewportWidth, viewportHeight);
                animationFrameId = null;
            }
        }

        /**
         * 画面左右のクラッカーから一斉に紙吹雪を打ち上げる演出
         * @param {boolean} isGrandFinale 全ロウソク消火時などの特大演出フラグ
         */
        function launchBirthdayCelebration(isGrandFinale = false) {
            const baseCount = prefersReducedMotion
                ? 18
                : (viewportWidth < 768 ? 38 : 60);
            const perSideCount = isGrandFinale ? Math.round(baseCount * 1.45) : baseCount;

            // 左下寄り・右下寄りから中央上方に向けて華やかに打ち上げ
            spawnConfettiBurst(viewportWidth * 0.12, viewportHeight * 0.72, perSideCount, -Math.PI * 0.34, Math.PI * 0.42);
            spawnConfettiBurst(viewportWidth * 0.88, viewportHeight * 0.72, perSideCount, -Math.PI * 0.66, Math.PI * 0.42);

            // 上部中央からも少し遅れてひらひら舞い落とす
            if (!prefersReducedMotion) {
                setTimeout(() => {
                    spawnConfettiBurst(viewportWidth * 0.5, 10, Math.round(perSideCount * 0.65), Math.PI * 0.5, Math.PI * 0.85);
                }, 220);

                // 特大フィナーレ時はさらに追加の祝福バーストを時間差で発射
                if (isGrandFinale) {
                    setTimeout(() => {
                        spawnConfettiBurst(viewportWidth * 0.28, viewportHeight * 0.45, Math.round(baseCount * 0.7), -Math.PI * 0.5, Math.PI * 0.9);
                        spawnConfettiBurst(viewportWidth * 0.72, viewportHeight * 0.45, Math.round(baseCount * 0.7), -Math.PI * 0.5, Math.PI * 0.9);
                    }, 480);
                }
            }

            triggerLogoBounce();
        }

        // 4. 誕生日ケーキ＆ロウソク消しモーダルの制御
        const cakeModal = document.getElementById('birthday-cake-modal');
        const cakeOverlay = document.getElementById('birthday-cake-overlay');
        const cakeCloseBtn = document.getElementById('birthday-cake-close-btn');
        const cakeAvatar = document.getElementById('birthday-cake-avatar');
        const cakeStatus = document.getElementById('birthday-cake-status');
        const cakeStage = document.getElementById('birthday-cake-stage');
        const cakeCandlesContainer = document.getElementById('birthday-cake-candles');
        const cakeWish = document.getElementById('birthday-cake-wish');
        const blowAllBtn = document.getElementById('birthday-blow-all-btn');
        const relightBtn = document.getElementById('birthday-relight-btn');
        const moreConfettiBtn = document.getElementById('birthday-more-confetti-btn');

        /**
         * 日本時間（JST）の西暦年を取得する（テスト用に ?year=2031 指定にも対応）
         */
        function getBirthdayJstYear() {
            const params = new URLSearchParams(window.location.search);
            const overrideYear = parseInt(params.get('year'), 10);
            if (!Number.isNaN(overrideYear) && overrideYear >= 2000 && overrideYear <= 9999) {
                return overrideYear;
            }
            try {
                const parts = new Intl.DateTimeFormat('ja-JP', {
                    timeZone: 'Asia/Tokyo',
                    year: 'numeric'
                }).formatToParts(new Date());
                const year = Number(parts.find(p => p.type === 'year')?.value);
                if (!Number.isNaN(year) && year > 0) {
                    return year;
                }
            } catch (err) {
                // フォールバックへ
            }
            const jstDate = new Date(Date.now() + 9 * 60 * 60 * 1000);
            return jstDate.getUTCFullYear();
        }

        /**
         * ロウソク本数を算出する（西暦の下3桁 + 9本：2026年=35本、2031年=40本）
         */
        function getBirthdayCandleCount(year) {
            return (year % 1000) + 9;
        }

        const totalCandleCount = getBirthdayCandleCount(getBirthdayJstYear());
        let candleButtons = [];

        /**
         * 算出された本数分のロウソクを複数段（ひな壇状）にバランスよく動的生成する
         */
        function buildBirthdayCandles(count) {
            if (!cakeCandlesContainer) return [];
            cakeCandlesContainer.innerHTML = '';

            // 1段あたり最大12本を基準に、各段の本数が均等になるよう自動分割
            const maxPerRow = 12;
            const rowCount = Math.max(1, Math.ceil(count / maxPerRow));
            const basePerRow = Math.floor(count / rowCount);
            const remainder = count % rowCount;

            const createdButtons = [];
            let candleIdx = 0;

            for (let r = 0; r < rowCount; r++) {
                const rowEl = document.createElement('div');
                rowEl.className = 'cake-candle-row';
                // 余りは手前側よりも奥側から順に配分して台形バランスを保つ
                const itemsInRow = basePerRow + (r < remainder ? 1 : 0);

                for (let c = 0; c < itemsInRow; c++) {
                    const colorNum = (candleIdx % 5) + 1;
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = `cake-candle candle-color-${colorNum}`;
                    btn.dataset.candleIndex = String(candleIdx);
                    btn.setAttribute('aria-label', `${candleIdx + 1}本目のロウソクの火を消す`);
                    btn.setAttribute('aria-pressed', 'false');

                    // 炎の揺れ位相を少しずつずらして自然なゆらめきにする
                    const flickerDelay = ((candleIdx * 0.13) % 0.9).toFixed(2);
                    btn.innerHTML = `
                        <span class="candle-smoke" aria-hidden="true"></span>
                        <span class="candle-flame" aria-hidden="true" style="animation-delay: ${flickerDelay}s;">
                            <span class="candle-flame-inner"></span>
                        </span>
                        <span class="candle-wick" aria-hidden="true"></span>
                        <span class="candle-body" aria-hidden="true"></span>
                    `;
                    rowEl.appendChild(btn);
                    createdButtons.push(btn);
                    candleIdx++;
                }
                cakeCandlesContainer.appendChild(rowEl);
            }
            return createdButtons;
        }

        candleButtons = buildBirthdayCandles(totalCandleCount);

        let blowAllTimers = [];
        let allCandlesOut = false;

        /**
         * 一括消火の待機タイマーをすべてクリアする
         */
        function clearBlowAllTimers() {
            blowAllTimers.forEach(timerId => clearTimeout(timerId));
            blowAllTimers = [];
        }

        /**
         * モーダル内のパンスト顔アバターをぷるぷる弾ませる
         */
        function triggerCakeAvatarBounce() {
            if (!cakeAvatar) return;
            cakeAvatar.classList.remove('is-celebrating');
            void cakeAvatar.offsetWidth;
            cakeAvatar.classList.add('is-celebrating');
        }

        if (cakeAvatar) {
            cakeAvatar.addEventListener('animationend', () => {
                cakeAvatar.classList.remove('is-celebrating');
            });
        }

        /**
         * 残りの点灯ロウソク数に応じてUI表示を更新する
         */
        function updateCandlesUI() {
            const remaining = candleButtons.filter(btn => !btn.classList.contains('is-out')).length;

            if (remaining > 0) {
                allCandlesOut = false;
                if (cakeStage) cakeStage.classList.remove('is-all-out');
                if (cakeStatus) {
                    cakeStatus.innerHTML = `ロウソクをクリック・なぞって火を消そう！（残り <strong id="birthday-candles-remaining">${remaining}</strong> / ${totalCandleCount} 本）`;
                }
                if (cakeWish) {
                    cakeWish.textContent = '';
                    cakeWish.classList.remove('is-visible');
                }
                if (blowAllBtn) blowAllBtn.style.display = 'inline-flex';
                if (relightBtn) relightBtn.style.display = 'none';
                if (moreConfettiBtn) moreConfettiBtn.style.display = 'none';
            } else if (!allCandlesOut) {
                // すべてのロウソクが消えた瞬間のフィナーレ演出
                allCandlesOut = true;
                clearBlowAllTimers();
                if (cakeStage) cakeStage.classList.add('is-all-out');
                if (cakeStatus) {
                    cakeStatus.textContent = `${totalCandleCount}本すべてのロウソクを吹き消しました！✨`;
                }
                if (cakeWish) {
                    cakeWish.textContent = '🎉 Happy Birthday newsaan! 素敵な1年になりますように！ 🎂✨';
                    cakeWish.classList.add('is-visible');
                }
                if (blowAllBtn) blowAllBtn.style.display = 'none';
                if (relightBtn) relightBtn.style.display = 'inline-flex';
                if (moreConfettiBtn) moreConfettiBtn.style.display = 'inline-flex';

                triggerCakeAvatarBounce();
                launchBirthdayCelebration(true);
            }
        }

        // 初期ステータスに算出本数を反映
        updateCandlesUI();

        /**
         * 指定されたロウソクの火を1本消す（煙アニメーション付き）
         */
        function extinguishCandle(candleBtn) {
            if (!candleBtn || candleBtn.classList.contains('is-out')) {
                return;
            }
            candleBtn.classList.add('is-out', 'is-smoking');
            candleBtn.setAttribute('aria-pressed', 'true');

            setTimeout(() => {
                candleBtn.classList.remove('is-smoking');
            }, 1150);

            updateCandlesUI();
        }

        /**
         * すべてのロウソクに火を灯し直して初期状態にリセットする
         */
        function relightAllCandles() {
            clearBlowAllTimers();
            allCandlesOut = false;
            candleButtons.forEach(btn => {
                btn.classList.remove('is-out', 'is-smoking');
                btn.setAttribute('aria-pressed', 'false');
            });
            updateCandlesUI();
        }

        /**
         * 誕生日ケーキモーダルを開く
         */
        function openBirthdayCakeModal() {
            if (!cakeModal) {
                launchBirthdayCelebration();
                return;
            }
            // 動画モーダルが開いていれば先に閉じて競合を防ぐ
            if (videoModal && videoModal.classList.contains('active')) {
                closeVideoModal();
            }
            // 全消火済みだった場合はもう一度楽しめるように火をつけ直す
            if (allCandlesOut) {
                relightAllCandles();
            }
            cakeModal.classList.add('active');
            cakeModal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            triggerCakeAvatarBounce();
            launchBirthdayCelebration(false);
        }

        /**
         * 誕生日ケーキモーダルを閉じる
         */
        function closeBirthdayCakeModal() {
            if (!cakeModal || !cakeModal.classList.contains('active')) return;
            clearBlowAllTimers();
            cakeModal.classList.remove('active');
            cakeModal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
        }

        // 各ロウソクのクリック／タップイベント登録
        candleButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                extinguishCandle(btn);
            });
        });

        // マウスドラッグ・指スワイプでなぞって連続消火できる操作
        if (cakeCandlesContainer) {
            let isSwipingCandles = false;

            const extinguishAtPoint = (clientX, clientY) => {
                const target = document.elementFromPoint(clientX, clientY);
                const candleBtn = target ? target.closest('.cake-candle') : null;
                if (candleBtn) {
                    extinguishCandle(candleBtn);
                }
            };

            cakeCandlesContainer.addEventListener('pointerdown', (e) => {
                isSwipingCandles = true;
                extinguishAtPoint(e.clientX, e.clientY);
            });

            cakeCandlesContainer.addEventListener('pointermove', (e) => {
                if (!isSwipingCandles) return;
                extinguishAtPoint(e.clientX, e.clientY);
            });

            window.addEventListener('pointerup', () => {
                isSwipingCandles = false;
            });

            window.addEventListener('pointercancel', () => {
                isSwipingCandles = false;
            });
        }

        // 「ふーっと全部消す！」ボタン: 本数に応じた爽快なテンポで順番に吹き消す
        if (blowAllBtn) {
            blowAllBtn.addEventListener('click', () => {
                clearBlowAllTimers();
                const litCandles = candleButtons.filter(btn => !btn.classList.contains('is-out'));
                if (litCandles.length === 0) return;
                const stepMs = Math.max(22, Math.min(90, Math.round(1500 / litCandles.length)));
                litCandles.forEach((btn, idx) => {
                    const timerId = setTimeout(() => {
                        extinguishCandle(btn);
                    }, idx * stepMs);
                    blowAllTimers.push(timerId);
                });
            });
        }

        // 「もういちど火をつける」ボタン
        if (relightBtn) {
            relightBtn.addEventListener('click', () => {
                relightAllCandles();
            });
        }

        // 「紙吹雪を飛ばす」ボタン
        if (moreConfettiBtn) {
            moreConfettiBtn.addEventListener('click', () => {
                triggerCakeAvatarBounce();
                launchBirthdayCelebration(true);
            });
        }

        // ケーキモーダルの閉じる操作（×ボタン・背景クリック・Escキー）
        if (cakeCloseBtn) {
            cakeCloseBtn.addEventListener('click', closeBirthdayCakeModal);
        }
        if (cakeOverlay) {
            cakeOverlay.addEventListener('click', closeBirthdayCakeModal);
        }
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && cakeModal && cakeModal.classList.contains('active')) {
                closeBirthdayCakeModal();
            }
        });

        // お祝いボタンクリックで誕生日ケーキモーダルを表示
        if (celebrateBtn) {
            celebrateBtn.addEventListener('click', () => {
                celebrateBtn.classList.remove('is-popping');
                void celebrateBtn.offsetWidth;
                celebrateBtn.classList.add('is-popping');
                openBirthdayCakeModal();
            });
        }

        // ロゴクリックでもお祝い紙吹雪を発射（遊び心演出）
        if (headerLogo) {
            headerLogo.addEventListener('click', () => {
                launchBirthdayCelebration(false);
            });
        }

        // 初回ロード時に自動で紙吹雪を打ち上げ（「視差効果を減らす」設定時は控えめにスキップ）
        if (!prefersReducedMotion) {
            setTimeout(() => launchBirthdayCelebration(false), 350);
        }
    }

    // --- アプリケーションの初期起動処理 ---
    
    const savedView = localStorage.getItem('viewMode') || 'grid';
    setViewMode(savedView);

    // 誕生日特別演出（12月25日またはプレビュー時のみ起動）
    initBirthdayCelebration();

    // 最初のLucideアイコンの全体読み込み
    lucide.createIcons();

    // URLから初期検索状態を取得してフォームUIに即時反映
    readStateFromURL();

    // 静的JSONをロードしてアプリを起動
    loadClipsJson();
});
