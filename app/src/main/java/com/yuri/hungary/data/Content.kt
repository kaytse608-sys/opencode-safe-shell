package com.yuri.hungary.data
data class Section(val title:String,val body:String)
object Content{
 val clothes=listOf(
  Section("季节穿衣","春/秋 5-20°C：薄外套+长裤，早晚温差大。夏 25-35°C：短袖短裤，注意防晒。冬 -5~5°C：羽绒服、帽子手套，室内暖气足（22°C+）内搭别太厚。"),
  Section("购物商场","布达佩斯：Westend、Árkád、Mammut、Allee。德布勒森：Fórum、Debrecen Plaza。快时尚 H&M/Zara/Reserved，运动 Decathlon（迪卡侬），鞋 Deichmann。"),
  Section("尺码对照","男鞋：EU40=25cm，41=26，42=27，43=28，44=29。衣服：S=170，M=175，L=180，XL=185。匈牙利偏大一码，试穿为准。"),
  Section("洗衣干洗","自助洗衣 Bubbles（布达佩斯连锁）。干洗 tisztító，衬衫约1500福林。公寓多无烘干，冬天室内晾干慢。"))
 val food=listOf(
  Section("匈牙利名菜","Gulyás 牛肉汤、Pörkölt 炖肉配 nokedli 面疙瘩、Lángos 油饼、Töltött káposzta 包菜卷、Dobos torta 多博斯蛋糕、Halászlé 鱼汤。"),
  Section("超市比价","Lidl/Aldi 最便宜，Tesco/Auchan 大而全，Spar 方便偏贵，CBA/Coop 本地小店。周日超市照常开（大店到21点）。瓶子押金50福林，机器退。"),
  Section("餐厅小费","账单常含12.5%服务费（szervizdíj），没含则给10%。刷卡小费要提前说金额。"),
  Section("点餐用语","菜单 Étlap / 今日推荐 Napi ajánlat / 不要辣 Nem csípősen kérem / 打包 Elvitelre kérem / 买单 A számlát kérem"))
 val home=listOf(
  Section("租房区域","德布勒森：市中心 Piac utca 周边、大学城 Egyetemváros、豪村 Hajdúszoboszló（温泉小镇）。两居约18-25万福林/月+杂费。签合同看 rezsi 杂费明细。"),
  Section("水电网办理","电 MVM、电费约37福林/kWh（限额内）；气 MVM；水当地水务；网 Telekom/Vodafone/Yettel，光纤约6000福林/月起。过户需合同+居留卡。"),
  Section("垃圾分类","黄桶塑料/金属、蓝桶纸、绿桶玻璃、棕桶厨余、黑桶其他。瓶子押金单独退。"),
  Section("维修求助","房东负责大修。紧急水管/电工搜 vízvezeték-szerelő / villanyszerelő。物业 közös képviselő。"))
 val travel=listOf(
  Section("火车 MÁV","mavcsoport.hu 买票，德布勒森-布达佩斯约2.5-3小时，提前买 Sparschiene 便宜。学生/年龄折扣带证件。"),
  Section("布达佩斯交通","BudapestGO App 买票，单程450福林，月票8950福林。上车打票/扫码，查票严。机场100E巴士2200福林直达市中心。"),
  Section("德布勒森 DKV","电车1/2号线，单程票400福林，上车打票。月票约7000福林。"),
  Section("打车 Bolt","Bolt/Főtaxi，正规打表。机场到市中心约10000-12000福林。别坐路边黑车。"),
  Section("驾照停车","中国驾照+翻译件可短期开，长期换匈牙利驾照。市中心停车收费，App Simple/Parkl 缴费，蓝线区限时。"))
 val holidays=listOf("元旦" to "01-01","国庆3月15" to "03-15","复活节周一" to "04-06","劳动节" to "05-01","圣灵降临" to "05-25","建国节8月20" to "08-20","革命纪念10月23" to "10-23","万圣节" to "11-01","圣诞" to "12-25")
 val phrases=listOf(
  "日常" to listOf("你好 Jó napot kívánok","早上好 Jó reggelt","谢谢 Köszönöm szépen","对不起 Elnézést","再见 Viszontlátásra","请帮帮我 Kérem, segítsen!","我不会匈牙利语 Nem beszélek magyarul","你会说英语吗 Beszél angolul?"),
  "购物" to listOf("多少钱 Mennyibe kerül?","太贵了 Túl drága","可以刷卡吗 Lehet kártyával fizetni?","要袋子 Zacskót kérek","发票 Számlát kérek"),
  "出行" to listOf("火车站 Vasútállomás","机场 Repülőtér","在哪里 Hol van?","左转 Balra","右转 Jobbra","直走 Egyenesen"),
  "餐饮" to listOf("菜单 Étlap","不要辣 Nem csípősen","打包 Elvitelre","买单 A számlát kérem","好吃 Nagyon finom"),
  "医疗紧急" to listOf("药店 Gyógyszertár","医院 Kórház","我不舒服 Rosszul vagyok","叫救护车 Hívjon mentőt!","警察 Rendőrség","紧急112"))
}
