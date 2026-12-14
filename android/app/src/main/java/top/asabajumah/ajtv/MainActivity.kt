package top.asabajumah.ajtv

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL

private const val SITE = "https://www.asabajumah.top"
private val cyan = Color(0xFF42E5F5)
private val panel = Color(0xFF12243A)
data class Station(val name:String,val country:String,val tags:String,val stream:String)
data class Channel(val name:String,val info:String,val page:String,val stream:String="",val premium:Boolean=false)

class MainActivity: ComponentActivity() {
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { AJTV() }
    }
}

@Composable
fun AJTV() {
    val ctx = LocalContext.current
    val player = remember { ExoPlayer.Builder(ctx).build() }
    var tab by remember { mutableStateOf("Home") }
    var query by remember { mutableStateOf("") }
    var country by remember { mutableStateOf("Worldwide") }
    var stations by remember { mutableStateOf<List<Station>>(emptyList()) }
    var status by remember { mutableStateOf("Loading stations…") }
    var title by remember { mutableStateOf("Nothing playing") }
    var playing by remember { mutableStateOf(false) }
    var videoMode by remember { mutableStateOf(false) }

    fun play(name:String,url:String,isVideo:Boolean) {
        if (url.isBlank()) return
        title=name; videoMode=isVideo
        player.setMediaItem(MediaItem.fromUri(url)); player.prepare(); player.play(); playing=true
    }
    LaunchedEffect(country,query) {
        status="Loading stations…"
        try { stations=radioSearch(country,query); status="${stations.size} stations found. Availability varies." }
        catch (_:Exception) { status="Unable to load stations. Check internet and retry." }
    }
    DisposableEffect(Unit) { onDispose { player.release() } }

    MaterialTheme(colorScheme=darkColorScheme(primary=cyan,background=Color(0xFF07111F),surface=panel)) {
        Scaffold(
            containerColor=Color(0xFF07111F),
            bottomBar={
                NavigationBar(containerColor=Color(0xFF0B1929)) {
                    listOf("Home","Radio","TV","Games","More").forEach { name ->
                        val icon=when(name) {
                            "Home"->Icons.Default.Home
                            "Radio"->Icons.Default.Radio
                            "TV"->Icons.Default.Tv
                            "Games"->Icons.Default.SportsEsports
                            else->Icons.Default.MoreHoriz
                        }
                        NavigationBarItem(selected=tab==name,onClick={tab=name},icon={Icon(icon,null)},label={Text(name)})
                    }
                }
            }
        ) { pad ->
            Column(Modifier.fillMaxSize().padding(pad)) {
                Column(Modifier.fillMaxWidth().padding(18.dp)) {
                    Text("AJ TV",color=cyan,fontSize=27.sp)
                    Text("RADIO • LIVE TV • GAMES • ENTERTAINMENT",color=Color.LightGray,fontSize=10.sp)
                }
                when(tab) {
                    "Home" -> LazyColumn(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(14.dp)) {
                        item { Card(colors=CardDefaults.cardColors(containerColor=panel)) {
                            Column(Modifier.padding(20.dp)) {
                                Text("ASABA JUMAH PRESENTS",color=cyan)
                                Text("Your entertainment world.",fontSize=28.sp)
                                Text("Worldwide radio, Uganda TV, games, news, films and books.")
                                Button(onClick={tab="Radio"}) { Text("Listen to radio") }
                            }
                        } }
                        item { Text("Explore AJ TV",color=cyan) }
                        items(listOf("Radio","TV","Games","More")) { name ->
                            Card(Modifier.fillMaxWidth().clickable { tab=name },colors=CardDefaults.cardColors(containerColor=panel)) {
                                Text("Open $name  →",Modifier.padding(20.dp))
                            }
                        }
                        item { Text("Now playing: $title",color=Color.LightGray) }
                    }
                    "Radio" -> Column(Modifier.fillMaxSize().padding(horizontal=14.dp)) {
                        Text("Radio stations",fontSize=24.sp,color=Color.White)
                        OutlinedTextField(query,{query=it},Modifier.fillMaxWidth(),label={Text("Search stations or genres")},singleLine=true)
                        Row {
                            FilterChip(country=="Worldwide",{country="Worldwide"},label={Text("Worldwide")})
                            Spacer(Modifier.width(8.dp))
                            FilterChip(country=="Uganda",{country="Uganda"},label={Text("Uganda")})
                        }
                        Text(status,color=Color.LightGray,fontSize=12.sp)
                        if(title!="Nothing playing") Row {
                            Text("Playing: $title",Modifier.weight(1f),color=cyan)
                            IconButton(onClick={if(playing){player.pause();playing=false}else{player.play();playing=true}}) {
                                Icon(if(playing) Icons.Default.Pause else Icons.Default.PlayArrow,null,tint=cyan)
                            }
                        }
                        LazyColumn(verticalArrangement=Arrangement.spacedBy(8.dp)) {
                            items(stations) { s ->
                                Card(Modifier.fillMaxWidth().clickable { play(s.name,s.stream,false) },colors=CardDefaults.cardColors(containerColor=panel)) {
                                    Row(Modifier.padding(13.dp)) {
                                        Icon(Icons.Default.Radio,null,tint=cyan)
                                        Spacer(Modifier.width(10.dp))
                                        Column {
                                            Text(s.name,color=Color.White)
                                            Text("${s.country} • ${s.tags}",color=Color.LightGray,fontSize=10.sp,maxLines=1)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    "TV" -> LazyColumn(Modifier.padding(15.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
                        item { Text("TV channels",fontSize=24.sp,color=Color.White); Text("Official broadcaster destinations. Premium services require a subscription.",color=Color.LightGray) }
                        items(tvChannels) { ch ->
                            Card(Modifier.fillMaxWidth().clickable {
                                if(ch.stream.isNotBlank()) play(ch.name,ch.stream,true)
                                else ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(ch.page)))
                            },colors=CardDefaults.cardColors(containerColor=panel)) {
                                Column(Modifier.padding(15.dp)) {
                                    Text(ch.name,color=Color.White)
                                    Text(ch.info,color=Color.LightGray,fontSize=11.sp)
                                    Text(if(ch.premium) "SUBSCRIPTION REQUIRED" else "OPEN OFFICIAL PAGE",color=cyan,fontSize=10.sp)
                                }
                            }
                        }
                        item { Text("In-app TV playback activates when you add a broadcaster-authorized direct stream URL to the channel configuration.",color=Color.Gray,fontSize=11.sp) }
                        if(videoMode) item { AndroidView(factory={ context -> PlayerView(context).apply { this.player = player; useController = true } },modifier=Modifier.fillMaxWidth().height(220.dp)) }
                    }
                    "Games" -> SimpleLink("Games","Browse games on Asaba Jumah's website", "$SITE/games.html") { open(ctx,it) }
                    else -> LazyColumn(Modifier.padding(15.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
                        item { Text("Entertainment",fontSize=24.sp,color=Color.White) }
                        items(listOf("News" to "$SITE/blog.html","Biography" to "$SITE/about.html","Films" to "$SITE/films.html","Books" to "$SITE/books.html","Official website" to SITE)) { (name,url) ->
                            Card(Modifier.fillMaxWidth().clickable { open(ctx,url) },colors=CardDefaults.cardColors(containerColor=panel)) { Text("$name  ↗",Modifier.padding(18.dp),color=Color.White) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SimpleLink(title:String,description:String,url:String,onOpen:(String)->Unit) {
    Column(Modifier.fillMaxSize().padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
        Text(title,fontSize=25.sp,color=Color.White); Text(description,color=Color.LightGray)
        Button(onClick={onOpen(url)}) { Text("Open $title") }
    }
}
private fun open(ctx:android.content.Context,url:String) { ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(url))) }

private suspend fun radioSearch(country:String,query:String):List<Station> = withContext(Dispatchers.IO) {
    val params=mutableListOf("limit=100","hidebroken=true","order=clickcount","reverse=true")
    if(country=="Uganda") params.add("country=Uganda")
    if(query.isNotBlank()) params.add("name="+Uri.encode(query))
    val conn=URL("https://de1.api.radio-browser.info/json/stations/search?"+params.joinToString("&")).openConnection() as HttpURLConnection
    conn.connectTimeout=12000; conn.readTimeout=15000
    conn.setRequestProperty("User-Agent","AJTV/1.0 Android")
    try {
        val arr=JSONArray(conn.inputStream.bufferedReader().use{it.readText()})
        (0 until arr.length()).mapNotNull { i ->
            val o=arr.getJSONObject(i)
            val url=o.optString("url_resolved").ifBlank { o.optString("url") }
            if(url.isBlank()) null else Station(o.optString("name","Radio"),o.optString("country"),o.optString("tags"),url)
        }
    } finally { conn.disconnect() }
}
private val tvChannels=listOf(
    Channel("NTV Uganda","Official live TV page","https://ntv.co.ug/live-tv"),
    Channel("NBS Television","Official broadcaster website","https://nbs.ug/"),
    Channel("UBC TV","Official broadcaster website","https://ubc.go.ug/tv/"),
    Channel("DStv Uganda","Premium • subscription required","https://www.dstv.com/en-ug/",premium=true)
)
