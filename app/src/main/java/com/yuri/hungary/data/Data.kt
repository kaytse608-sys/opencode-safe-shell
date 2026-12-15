package com.yuri.hungary.data
import android.content.Context
import androidx.room.*
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.GET
import retrofit2.http.Path
import kotlinx.coroutines.flow.Flow

@Entity(tableName="history")
data class History(@PrimaryKey(autoGenerate=true) val id:Int=0,val text:String,val time:Long=System.currentTimeMillis())
@Entity(tableName="fav")
data class Fav(@PrimaryKey val phrase:String)
@Dao interface Dao{
 @Query("SELECT * FROM history ORDER BY id DESC LIMIT 20") fun history():Flow<List<History>>
 @Insert suspend fun add(h:History)
 @Query("SELECT * FROM fav") fun favs():Flow<List<Fav>>
 @Insert(onConflict=OnConflictStrategy.IGNORE) suspend fun fav(f:Fav)
 @Delete suspend fun unfav(f:Fav)
}
@Database(entities=[History::class,Fav::class],version=1,exportSchema=false)
abstract class Db:RoomDatabase(){abstract fun dao():Dao
 companion object{fun get(c:Context)=Room.databaseBuilder(c,Db::class.java,"hungary.db").build()}}

data class Rates(val rates:Map<String,Double>)
interface Api{@GET("v6/latest/{base}") suspend fun rates(@Path("base") base:String):Rates}
object Net{
 val api:Api=Retrofit.Builder().baseUrl("https://open.er-api.com/")
  .addConverterFactory(GsonConverterFactory.create()).build().create(Api::class.java)
 suspend fun weather(lat:Double,lon:Double):String{
  val u="https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lon&current=temperature_2m&daily=temperature_2m_max,temperature_2m_min&timezone=Europe/Budapest"
  val s=java.net.URL(u).readText()
  val t=Regex(""""temperature_2m":([-\d.]+)""").find(s)?.groupValues?.get(1)?:"?"
  val max=Regex(""""temperature_2m_max":\[([-\d.,]+)""").find(s)?.groupValues?.get(1)?.split(",")?.take(4)?:emptyList()
  val min=Regex(""""temperature_2m_min":\[([-\d.,]+)""").find(s)?.groupValues?.get(1)?.split(",")?.take(4)?:emptyList()
  return "现在 ${t}°C\n未来4天最高 ${max.joinToString("/")}°C\n最低 ${min.joinToString("/")}°C"
 }
}
class Repo(private val dao:Dao){
 fun history()=dao.history(); fun favs()=dao.favs()
 suspend fun addHistory(t:String)=dao.add(History(text=t))
 suspend fun toggleFav(p:String,on:Boolean){if(on)dao.fav(Fav(p))else dao.unfav(Fav(p))}
 suspend fun rates(base:String)=Net.api.rates(base).rates
 suspend fun weather(lat:Double,lon:Double)=Net.weather(lat,lon)
}
