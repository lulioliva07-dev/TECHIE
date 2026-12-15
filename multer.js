const multer = require("multer");
const path = require("path");


const storage = multer.diskStorage({

    destination: function(req, file, cb){

        let carpeta = "public/uploads/imagenes";


        if(file.fieldname === "video"){
            carpeta = "public/uploads/videos";
        }


        if(file.fieldname === "animacion"){
            carpeta = "public/uploads/animaciones";
        }


        cb(null, carpeta);

    },


    filename:function(req,file,cb){


        const nombre =
        Date.now() +
        "-" +
        file.originalname.replace(/\s+/g,"_");


        cb(null,nombre);

    }

});


module.exports = multer({storage});