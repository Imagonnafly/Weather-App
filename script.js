const API_KEY = 'c60487ceeb60863bb0dc712723232875';
const BASE_WEATHER_URL = 'https://api.openweathermap.org/data/2.5/weather';
const BASE_FORECAST_URL = 'https://api.openweathermap.org/data/2.5/forecast';
const BASE_GEO_URL = 'https://api.openweathermap.org/geo/1.0/direct';

let currentUnit = localStorage.getItem('weatherUnit') || 'metric';
let favorites = JSON.parse(localStorage.getItem('weatherFavs')) || [];
let currentCityData = null;
let currentForecastData = null;
let weatherChartInstance = null;
let currentChartMode = 'temp'; 

const body = document.getElementById('app-body');
const themeToggle = document.getElementById('theme-toggle');
const unitToggle = document.getElementById('unit-toggle');
const searchBtn = document.getElementById('search-btn');
const gpsBtn = document.getElementById('gps-btn');
const cityInput = document.getElementById('city-input');
const autocompleteList = document.getElementById('autocomplete-list');
const favBtn = document.getElementById('fav-btn');
const chartBtns = document.querySelectorAll('.chart-btn');

window.onload = () => {
    if(localStorage.getItem('darkTheme') === 'true') toggleTheme();
    unitToggle.textContent = currentUnit === 'metric' ? '°C' : '°F';
    renderFavorites();
    if(favorites.length > 0) fetchWeather(favorites[0]);
};

themeToggle.addEventListener('click', () => {
    toggleTheme();
    localStorage.setItem('darkTheme', body.classList.contains('dark-theme'));
});

unitToggle.addEventListener('click', () => {
    currentUnit = currentUnit === 'metric' ? 'imperial' : 'metric';
    unitToggle.textContent = currentUnit === 'metric' ? '°C' : '°F';
    localStorage.setItem('weatherUnit', currentUnit);
    if(currentCityData) fetchWeather(currentCityData.name); 
});

searchBtn.addEventListener('click', () => {
    autocompleteList.classList.add('hidden');
    fetchWeather(cityInput.value);
});

favBtn.addEventListener('click', toggleFavorite);

gpsBtn.addEventListener('click', () => {
    if ("geolocation" in navigator) {
        document.getElementById('loading-spinner').classList.remove('hidden');
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude } = position.coords;
                try {
                    const geoRes = await fetch(`https://api.openweathermap.org/geo/1.0/reverse?lat=${latitude}&lon=${longitude}&limit=1&appid=${API_KEY}`);
                    const geoData = await geoRes.json();
                    if(geoData.length > 0) {
                        fetchWeather(geoData[0].name);
                    } else {
                        throw new Error("Could not determine city from coordinates.");
                    }
                } catch(err) {
                    alert("GPS Error: " + err.message);
                    document.getElementById('loading-spinner').classList.add('hidden');
                }
            },
            (error) => {
                alert("Location access denied or unavailable. Please enable location permissions in your browser.");
                document.getElementById('loading-spinner').classList.add('hidden');
            }
        );
    } else {
        alert("Geolocation is not supported by your browser.");
    }
});

let debounceTimer;
cityInput.addEventListener('input', (e) => {
    clearTimeout(debounceTimer);
    const query = e.target.value.trim();
    
    if (query.length < 3) {
        autocompleteList.classList.add('hidden');
        return;
    }

    debounceTimer = setTimeout(async () => {
        try {
            const res = await fetch(`${BASE_GEO_URL}?q=${query}&limit=5&appid=${API_KEY}`);
            const data = await res.json();
            
            autocompleteList.innerHTML = '';
            if (data.length > 0) {
                data.forEach(city => {
                    const li = document.createElement('li');
                    li.className = 'autocomplete-item';
                    li.textContent = `${city.name}, ${city.state ? city.state + ', ' : ''}${city.country}`;
                    li.onclick = () => {
                        cityInput.value = city.name;
                        autocompleteList.classList.add('hidden');
                        fetchWeather(city.name);
                    };
                    autocompleteList.appendChild(li);
                });
                autocompleteList.classList.remove('hidden');
            } else {
                autocompleteList.classList.add('hidden');
            }
        } catch (err) {
            console.error("Autocomplete error:", err);
        }
    }, 400);
});

document.addEventListener('click', (e) => {
    if(e.target !== cityInput) autocompleteList.classList.add('hidden');
});

async function fetchWeather(city) {
    if(!city) return;
    document.getElementById('loading-spinner').classList.remove('hidden');
    
    try {
        const [currentRes, forecastRes] = await Promise.all([
            fetch(`${BASE_WEATHER_URL}?q=${city}&units=${currentUnit}&appid=${API_KEY}`),
            fetch(`${BASE_FORECAST_URL}?q=${city}&units=${currentUnit}&appid=${API_KEY}`)
        ]);

        if (!currentRes.ok) throw new Error("City not found. Please try again.");

        currentCityData = await currentRes.json();
        currentForecastData = await forecastRes.json();
        
        updateUI(currentCityData, currentForecastData);
        updateFavoritesUI();
    } catch (error) {
        alert(error.message);
    } finally {
        document.getElementById('loading-spinner').classList.add('hidden');
    }
}

function updateUI(current, forecast) {
    const symbol = currentUnit === 'metric' ? '°C' : '°F';
    const speedUnit = currentUnit === 'metric' ? 'm/s' : 'mph';

    document.getElementById('location-display').textContent = `${current.name}, ${current.sys.country}`;
    document.getElementById('temperature').textContent = `${Math.round(current.main.temp)}${symbol}`;
    document.getElementById('description').textContent = current.weather[0].description;
    document.getElementById('weather-icon').src = `https://openweathermap.org/img/wn/${current.weather[0].icon}@4x.png`;
    
    document.getElementById('feels-like').textContent = `${Math.round(current.main.feels_like)}${symbol}`;
    document.getElementById('humidity').textContent = `${current.main.humidity}%`;
    document.getElementById('wind-speed').textContent = `${current.wind.speed} ${speedUnit}`;
    document.getElementById('wind-dir').textContent = getCompassDirection(current.wind.deg);
    document.getElementById('sunrise').textContent = new Date(current.sys.sunrise * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
    document.getElementById('moon-phase').textContent = getMoonPhase();

    renderWeatherParticles(current.weather[0].main);

    renderChart(forecast.list.slice(0, 8), currentChartMode);

    const forecastContainer = document.getElementById('forecast-container');
    forecastContainer.innerHTML = '';
    const dailyData = forecast.list.filter(item => item.dt_txt.includes('12:00:00'));

    dailyData.forEach(item => {
        const day = new Date(item.dt * 1000).toLocaleDateString([], {weekday: 'short'});
        forecastContainer.innerHTML += `
            <div class="timeline-item">
                <span class="time-label">${day}</span>
                <img src="https://openweathermap.org/img/wn/${item.weather[0].icon}.png" alt="icon">
                <span style="font-weight: bold;">${Math.round(item.main.temp)}${symbol}</span>
            </div>
        `;
    });

    document.getElementById('weather-dashboard').classList.remove('hidden');
}

chartBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        chartBtns.forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        currentChartMode = e.target.getAttribute('data-dataset');
        renderChart(currentForecastData.list.slice(0, 8), currentChartMode);
    });
});

function renderChart(hourlyData, mode) {
    const ctx = document.getElementById('weatherChart').getContext('2d');
    const labels = hourlyData.map(item => new Date(item.dt * 1000).toLocaleTimeString([], {hour: 'numeric'}));
    
    let chartData, chartLabel, chartColor, chartBg;

    if (mode === 'temp') {
        chartData = hourlyData.map(item => item.main.temp);
        chartLabel = `Temperature (${currentUnit === 'metric' ? '°C' : '°F'})`;
        chartColor = '#4facfe';
        chartBg = 'rgba(79, 172, 254, 0.2)';
    } else if (mode === 'humidity') {
        chartData = hourlyData.map(item => item.main.humidity);
        chartLabel = 'Humidity (%)';
        chartColor = '#00f2fe';
        chartBg = 'rgba(0, 242, 254, 0.2)';
    } else if (mode === 'wind') {
        chartData = hourlyData.map(item => item.wind.speed);
        chartLabel = `Wind Speed (${currentUnit === 'metric' ? 'm/s' : 'mph'})`;
        chartColor = '#f6d365';
        chartBg = 'rgba(246, 211, 101, 0.2)';
    }

    if(weatherChartInstance) weatherChartInstance.destroy();

    const isDark = body.classList.contains('dark-theme');
    const gridColor = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';
    const textColor = isDark ? '#ffffff' : '#2d3436';

    weatherChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: chartLabel,
                data: chartData,
                borderColor: chartColor,
                backgroundColor: chartBg,
                borderWidth: 3,
                tension: 0.4, 
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: { grid: { color: gridColor }, ticks: { color: textColor } },
                y: { grid: { color: gridColor }, ticks: { color: textColor } }
            }
        }
    });
}

function toggleTheme() {
    body.classList.toggle('dark-theme');
    body.classList.toggle('light-theme');
}

function getCompassDirection(degrees) {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return directions[Math.round(degrees / 45) % 8];
}

function getMoonPhase() {
    const date = new Date();
    let r = date.getFullYear() % 100; r %= 19;
    if (r > 9) r -= 19;
    r = ((r * 11) % 30) + parseInt(date.getMonth() + 1) + parseInt(date.getDate());
    if (date.getMonth() + 1 < 3) r += 2; r -= ((date.getFullYear()<2000)? 4: 8.3); r = Math.floor(r + 0.5) % 30;
    if (r < 0) r += 30;
    
    if (r === 0) return 'New Moon 🌑';
    if (r > 0 && r < 7) return 'Waxing Crescent 🌒';
    if (r >= 7 && r < 8) return 'First Quarter 🌓';
    if (r >= 8 && r < 14) return 'Waxing Gibbous 🌔';
    if (r >= 14 && r < 16) return 'Full Moon 🌕';
    if (r >= 16 && r < 22) return 'Waning Gibbous 🌖';
    if (r >= 22 && r < 23) return 'Last Quarter 🌗';
    return 'Waning Crescent 🌘';
}

function renderWeatherParticles(condition) {
    const container = document.getElementById('weather-particles');
    container.innerHTML = ''; 
    if (condition === 'Rain') {
        for(let i=0; i<50; i++) {
            let drop = document.createElement('div');
            drop.className = 'rain-drop';
            drop.style.left = `${Math.random() * 100}vw`;
            drop.style.animationDuration = `${Math.random() * 0.5 + 0.5}s`;
            drop.style.animationDelay = `${Math.random()}s`;
            container.appendChild(drop);
        }
    }
}

function toggleFavorite() {
    if(!currentCityData) return;
    const city = currentCityData.name;
    const index = favorites.indexOf(city);
    if (index === -1) favorites.push(city);
    else favorites.splice(index, 1);
    
    localStorage.setItem('weatherFavs', JSON.stringify(favorites));
    updateFavoritesUI();
    renderFavorites();
}

function updateFavoritesUI() {
    if(!currentCityData) return;
    favBtn.textContent = favorites.includes(currentCityData.name) ? '★' : '☆';
}

function renderFavorites() {
    const list = document.getElementById('favorites-list');
    list.innerHTML = '';
    favorites.forEach(city => {
        const span = document.createElement('span');
        span.className = 'fav-item';
        span.textContent = city;
        span.onclick = () => { cityInput.value = city; fetchWeather(city); };
        list.appendChild(span);
    });
}

function applyWeatherTheme(condition) {
    const body = document.body;
    const bgLayer = document.getElementById('weather-particles');
    
    body.classList.remove('sunny', 'rainy', 'snowy', 'stormy', 'night');
    
    switch(condition.toLowerCase()) {
        case 'clear':
            body.classList.add('sunny');
            break;
        case 'rain':
        case 'drizzle':
            body.classList.add('rainy');
            renderRain();
            break;
        case 'snow':
            body.classList.add('snowy');
            renderSnow();
            break;
        case 'thunderstorm':
            body.classList.add('stormy');
            body.classList.add('thunder-mode');
            break;
        default:
            body.classList.add('night');
    }
}

function renderSnow() {
    const container = document.getElementById('weather-particles');
    for(let i=0; i<100; i++) {
        const flake = document.createElement('div');
        flake.className = 'snow-flake';
        flake.style.left = Math.random() * 100 + 'vw';
        flake.style.animationDuration = (Math.random() * 3 + 2) + 's';
        container.appendChild(flake);
    }
}