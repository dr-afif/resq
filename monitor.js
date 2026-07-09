document.addEventListener('DOMContentLoaded', () => {
    const config = window.RESQ_CONFIG || {};
    const SUPABASE_URL = config.supabaseUrl || "";
    const SUPABASE_ANON_KEY = config.supabaseAnonKey || "";

    const ZONE_CACHE_KEY = "resq_cache_zoneMonitor";
    
    // Initialize Supabase Client
    let supabaseClient = null;
    if (SUPABASE_URL && SUPABASE_ANON_KEY && typeof window.supabase !== 'undefined') {
        supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    } else {
        console.warn("Supabase configuration missing or script not loaded.", {
            hasUrl: !!SUPABASE_URL,
            hasKey: !!SUPABASE_ANON_KEY,
            hasSupabase: typeof window.supabase !== 'undefined'
        });
    }

    function formatStatusTime(timestamp) {
        const date = new Date(timestamp || Date.now());
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    }

    function setZoneStatus(message) {
        const lastUpdatedEl = document.getElementById('last-updated');
        if (lastUpdatedEl) lastUpdatedEl.textContent = message;
    }

    function readCachedZoneData() {
        try {
            const cached = localStorage.getItem(ZONE_CACHE_KEY);
            return cached ? JSON.parse(cached) : null;
        } catch (error) {
            return null;
        }
    }

    function writeCachedZoneData(zones, timestamp) {
        try {
            localStorage.setItem(ZONE_CACHE_KEY, JSON.stringify({
                zones,
                timestamp: timestamp || Date.now()
            }));
        } catch (error) {
        }
    }

    function renderCachedZoneData() {
        const cached = readCachedZoneData();
        if (!cached || !cached.zones) return false;

        updateDashboard(cached.zones);
        setZoneStatus(`Cached data from ${formatStatusTime(cached.timestamp)}`);
        return true;
    }

    async function fetchInitialData() {
        if (!supabaseClient) {
            setZoneStatus("Offline / configuration missing");
            return;
        }
        
        try {
            const { data, error } = await supabaseClient.from('hospital_live_state').select().eq('id', 1).single();
            if (error) throw error;
            
            if (data) {
                const timestamp = Date.now();
                const mappedZones = mapSupabaseToZones(data);
                updateDashboard(mappedZones);
                writeCachedZoneData(mappedZones, timestamp);
                setZoneStatus(`Live / updated ${formatStatusTime(timestamp)}`);
            }
        } catch (err) {
            console.error("Failed to fetch initial Supabase data:", err);
            if (readCachedZoneData()) {
                setZoneStatus("Offline / cached data");
            }
        }
    }
    
    function mapSupabaseToZones(state) {
        return {
            green: { seen: state.green_seen || 0, total: state.green_total || 0, over4h: state.green_over4h || 0, over6h: state.green_over6h || 0 },
            yellow: { seen: state.yellow_seen || 0, total: state.yellow_total || 0, over4h: state.yellow_over4h || 0, over6h: state.yellow_over6h || 0 },
            red: { seen: state.red_seen || 0, total: state.red_total || 0, over4h: state.red_over4h || 0, over6h: state.red_over6h || 0 },
            epau: { total: state.epau_total || 0 }
        };
    }

    function setupRealtimeSubscription() {
        if (!supabaseClient) return;
        
        supabaseClient
            .channel('live_state_sync')
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'hospital_live_state', filter: 'id=eq.1' }, (payload) => {
                const state = payload.new;
                const mappedZones = mapSupabaseToZones(state);
                const timestamp = Date.now();
                updateDashboard(mappedZones);
                writeCachedZoneData(mappedZones, timestamp);
                setZoneStatus(`Live / updated ${formatStatusTime(timestamp)}`);
            })
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                    console.log('Successfully subscribed to Supabase realtime changes.');
                }
            });
    }

    function updateDashboard(zones) {
        // Update Zones
        ['green', 'yellow', 'red'].forEach(zoneKey => {
            const data = zones[zoneKey];
            if (!data) return;

            const prefix = zoneKey.charAt(0); // 'g', 'y', 'r'

            // Text values
            const elSeen = document.getElementById(`${prefix}-seen`);
            const elTotal = document.getElementById(`${prefix}-total`);
            const el4h = document.getElementById(`${prefix}-4h`);
            const el6h = document.getElementById(`${prefix}-6h`);

            if (elSeen) elSeen.innerText = data.seen;
            if (elTotal) elTotal.innerText = data.total;
            if (el4h) el4h.innerText = data.over4h;
            if (el6h) el6h.innerText = data.over6h;

            // Progress Bar
            const percent = data.total > 0 ? (data.seen / data.total) * 100 : 0;
            const bar = document.getElementById(`${prefix}-bar`);
            if (bar) {
                bar.style.width = `${percent}%`;
            }
        });

        // Update EPAU
        if (zones.epau) {
            const elEpauTotal = document.getElementById('e-total');
            if (elEpauTotal) elEpauTotal.innerText = zones.epau.total;
        }
    }

    // Initial load
    renderCachedZoneData();
    fetchInitialData();
    setupRealtimeSubscription();
});
