package com.yuri.hungary.ui
import android.app.Application
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.*
import androidx.compose.ui.unit.dp
import androidx.lifecycle.*
import androidx.navigation.compose.*
import com.yuri.hungary.data.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import java.time.*
import java.time.format.DateTimeFormatter

class VM(app:Application):AndroidViewModel(app){
 private val repo=Repo(Db.get(app).dao())
 val history=repo.history().stateIn(viewModelScope,SharingStarted.Lazily,emptyList())
 val favs=repo.favs().stateIn(viewModelScope,SharingStarted.Lazily,emptyList())
 var weather by mutableStateOf("加载中…"); var rateText by mutableStateOf("")
 init{refresh()}
 fun refresh(){viewModelScope.launch{
  weather=try{"德布勒森 "+repo.weather(47.53,21.62)+"\n\n豪村 "+repo.weather(47.44,21.39)+"\n\n布达佩斯 "+repo.weather(47.50,19.04)}catch(e:Exception){"天气加载失败"}
  rateText=try{val r=repo.rates("EUR");"€1 = %.0f HUF = ¥%.2f = $%.2f".format(r["HUF"],r["CNY"],r["USD"])}catch(e:Exception){"汇率加载失败"}
 }}
 fun convert(amount:Double,base:String,cb:(String)->Unit){viewModelScope.launch{
  try{val r=repo.rates(base);val t="%.2f %s = %.0f HUF = €%.2f = ¥%.2f = $%.2f".format(amount,base,amount*(r["HUF"]?:0.0),amount*(r["EUR"]?:0.0),amount*(r["CNY"]?:0.0),amount*(r["USD"]?:0.0))
  repo.addHistory(t);cb(t)}catch(e:Exception){cb("换算失败，检查网络")}}}
 fun toggleFav(p:String,on:Boolean){viewModelScope.launch{repo.toggleFav(p,on)}}
}

@Composable fun CardList(items:List<Section>){
 LazyColumn(Modifier.fillMaxSize().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
  items(items){s->Card(Modifier.fillMaxWidth()){Column(Modifier.padding(16.dp)){
   Text(s.title,style=MaterialTheme.typography.titleMedium)
   Spacer(Modifier.height(6.dp));Text(s.body,style=MaterialTheme.typography.bodyMedium)}}}}}

@Composable fun Home(vm:VM){
 val today=LocalDate.now()
 val next=Content.holidays.map{val d=LocalDate.parse("${today.year}-${it.second}");it.first to if(d.isBefore(today))d.plusYears(1)else d}
  .minByOrNull{it.second}
 LazyColumn(Modifier.fillMaxSize().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
  item{Text("匈牙利生活助手",style=MaterialTheme.typography.headlineMedium)}
  item{Card(Modifier.fillMaxWidth()){Column(Modifier.padding(16.dp)){Text("天气",style=MaterialTheme.typography.titleMedium);Text(vm.weather)}}}
  item{Card(Modifier.fillMaxWidth()){Column(Modifier.padding(16.dp)){Text("汇率速览",style=MaterialTheme.typography.titleMedium);Text(vm.rateText)}}}
  item{Card(Modifier.fillMaxWidth()){Column(Modifier.padding(16.dp)){Text("节假日",style=MaterialTheme.typography.titleMedium)
   Text(if(next!=null)"下一个：${next.first} ${next.second}，还有 ${java.time.temporal.ChronoUnit.DAYS.between(today,next.second)} 天" else "")}}}
  item{Button(onClick={vm.refresh()}){Text("刷新天气汇率")}}
 }
}

@Composable fun Exchange(vm:VM){
 var amt by remember{mutableStateOf("")};var base by remember{mutableStateOf("HUF")};var out by remember{mutableStateOf("")}
 val history by vm.history.collectAsState()
 LazyColumn(Modifier.fillMaxSize().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
  item{Text("汇率换算",style=MaterialTheme.typography.headlineSmall)}
  item{OutlinedTextField(amt,{amt=it},label={Text("金额")},modifier=Modifier.fillMaxWidth())}
  item{Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){listOf("HUF","EUR","CNY","USD").forEach{c->
   FilterChip(base==c,{base=c},label={Text(c)})}}}
  item{Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
   listOf(1000,5000,10000,50000).forEach{a->AssistChip(onClick={amt=a.toString();vm.convert(a.toDouble(),base){out=it}},label={Text("$a")})}}}
  item{Button(onClick={amt.toDoubleOrNull()?.let{vm.convert(it,base){o->out=o}}},Modifier.fillMaxWidth()){Text("换算")}}
  item{Text(out,style=MaterialTheme.typography.titleMedium)}
  item{Text("换算历史（Room）",style=MaterialTheme.typography.titleMedium)}
  items(history){h->Text(h.text)}
 }
}

@Composable fun Phrases(vm:VM){
 var q by remember{mutableStateOf("")};val favs by vm.favs.collectAsState()
 val ctx=LocalContext.current
 LazyColumn(Modifier.fillMaxSize().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
  item{Text("常用语",style=MaterialTheme.typography.headlineSmall)}
  item{OutlinedTextField(q,{q=it},label={Text("搜索中文/匈牙利语")},modifier=Modifier.fillMaxWidth())}
  Content.phrases.forEach{(cat,list)->
   val filtered=list.filter{it.contains(q,true)}
   if(filtered.isNotEmpty()){
    item{Text(cat,style=MaterialTheme.typography.titleMedium)}
    items(filtered){p->val on=favs.any{it.phrase==p}
     Card(Modifier.fillMaxWidth()){Row(Modifier.padding(12.dp)){
      Text(p,Modifier.weight(1f))
      IconButton(onClick={vm.toggleFav(p,!on)}){Icon(if(on)Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,null)}
      IconButton(onClick={val cm=ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
       cm.setPrimaryClip(android.content.ClipData.newPlainText("phrase",p))}){Icon(Icons.Filled.ContentCopy,null)}
     }}}
   }
  }
 }
}

@Composable fun App(vm:VM){
 val nav=rememberNavController()
 val tabs=listOf("home" to "首页","clothes" to "衣","food" to "食","home2" to "住","travel" to "行","fx" to "汇率","phrase" to "常用语")
 Scaffold(bottomBar={NavigationBar{tabs.forEach{(route,label)->
  NavigationBarItem(selected=false,onClick={nav.navigate(route){launchSingleTop=true}},icon={Icon(Icons.Filled.Home,null)},label={Text(label)})}}}){pad->
  NavHost(nav,"home",Modifier.padding(pad)){
   composable("home"){Home(vm)}
   composable("clothes"){CardList(Content.clothes)}
   composable("food"){CardList(Content.food)}
   composable("home2"){CardList(Content.home)}
   composable("travel"){CardList(Content.travel)}
   composable("fx"){Exchange(vm)}
   composable("phrase"){Phrases(vm)}
  }
 }
}
